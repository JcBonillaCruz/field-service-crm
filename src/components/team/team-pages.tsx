import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Invite, Member, canManageTeam } from "@/lib/team";
import NoAccess from "@/components/customers/NoAccess";
import TeamView, { WorkInfo } from "@/components/team/TeamView";
import InviteForm from "@/components/team/InviteForm";
import MemberForm, { MemberTypeRate, PayRate, WorkProfile } from "@/components/team/MemberForm";
import CrewPeople, { CrewPerson } from "@/components/team/CrewPeople";
import { TeamTabs } from "@/components/ui/MergedTabs";
import { canManageJobs } from "@/lib/jobs";
import CrewProfile from "@/components/team/CrewProfile";
import type { PersonPay } from "@/components/team/payroll/PersonTabs";
import type { Deduction } from "@/lib/deductions";
import { canSeeCompanyMoney, companyInfo, financeContext } from "@/lib/payroll-server";
import { capFor, loadPayrollSettings, loadPayrollYear } from "@/lib/payroll-settings";

// =====================================================================
// Team es el mismo en todas las apps; solo cambia la dirección para que el menú
// lateral siga siendo el de la app donde estabas (Finances, Inventory o Jobs).
// =====================================================================
export async function TeamListPage({ searchParams }: { searchParams: { tab?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageTeam(current.role)) return <NoAccess />;
  const canPay = current.role === "owner" || current.role === "manager";
  const [members, invites, vans, work, crewPeople, crewPay, crewTypes] = await Promise.all([
    supabase.rpc("team_members", { p_company: current.id }),
    supabase.from("company_invites").select("id, email, full_name, role, job_title, phone, token, invited_by_name, created_at, expires_at, accepted_at, revoked_at")
      .eq("company_id", current.id).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false }),
    supabase.from("inventory_locations").select("name, assigned_user_id").eq("company_id", current.id).eq("kind", "van").eq("is_active", true),
    supabase.from("member_work_profiles").select("user_id, worker_type, can_receive_jobs").eq("company_id", current.id),
    // Paso 7.6c: gente de cuadrilla sin app (y su pago, solo dueño y manager)
    supabase.from("crew_members").select("id, name, phone, crews(name, color)").eq("company_id", current.id).is("user_id", null).eq("is_active", true).order("name"),
    canPay ? supabase.from("crew_member_pay").select("member_id, worker_type, pay_type, pay_rate").eq("company_id", current.id) : Promise.resolve({ data: [], error: null }),
    canPay ? supabase.from("crew_member_job_rates").select("member_id, job_type_id, amount").eq("company_id", current.id) : Promise.resolve({ data: [], error: null }),
  ]);
  const payOf = new Map(((crewPay.error ? [] : crewPay.data) ?? []).map((x) => [x.member_id as string, x as { worker_type: "employee" | "subcontractor"; pay_type: CrewPerson["pay_type"]; pay_rate: number | null }]));
  const typesOf: Record<string, Record<string, number>> = {};
  for (const x of ((crewTypes.error ? [] : crewTypes.data) ?? []) as { member_id: string; job_type_id: string; amount: number }[]) (typesOf[x.member_id] ??= {})[x.job_type_id] = Number(x.amount);
  const people: CrewPerson[] = ((crewPeople.error ? [] : crewPeople.data) ?? []).map((m) => {
    const c = (Array.isArray(m.crews) ? m.crews[0] : m.crews) as { name: string; color: string } | null;
    const pp = payOf.get(m.id as string);
    return { id: m.id as string, name: m.name as string, phone: (m.phone as string | null) ?? null, crew: c?.name ?? "", color: c?.color ?? "#94a3b8",
      worker_type: pp?.worker_type ?? "employee", pay_type: pp?.pay_type ?? null, pay_rate: pp?.pay_rate == null ? null : Number(pp.pay_rate), type_rates: typesOf[m.id as string] ?? {} };
  });
  const vanOf: Record<string, string> = {};
  (vans.data ?? []).forEach((v) => { if (v.assigned_user_id) vanOf[v.assigned_user_id as string] = v.name as string; });
  const workOf: Record<string, WorkInfo> = {};
  ((work.data ?? []) as (WorkInfo & { user_id: string })[]).forEach((w) => { workOf[w.user_id] = { worker_type: w.worker_type, can_receive_jobs: w.can_receive_jobs }; });
  return (
    <>
      {/* Paso 10k: Días libres ahora vive aquí, como pestaña de Equipo */}
      <TeamTabs active="team" showOff={canManageJobs(current.role)} canPay={canPay} />
      <TeamView companyId={current.id} members={(members.data ?? []) as Member[]} invites={(invites.data ?? []) as Invite[]} vanOf={vanOf} work={workOf}
        me={user.id} myRole={current.role} needsSql={Boolean(members.error || invites.error)} initialTab={searchParams.tab === "invites" ? "invites" : "members"} />
      <CrewPeople people={people} canPay={canPay} />
    </>
  );
}

export async function TeamInvitePage({ searchParams }: { searchParams: { role?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageTeam(current.role)) return <NoAccess />;
  const role = ["manager", "office", "technician"].includes(searchParams.role ?? "") ? searchParams.role as "manager" | "office" | "technician" : "technician";
  // Para avisar antes de enviar si ese correo ya está en el equipo o ya tiene una invitación
  const [members, invites] = await Promise.all([
    supabase.rpc("team_members", { p_company: current.id }),
    supabase.from("company_invites").select("id, email, full_name, created_at").eq("company_id", current.id).is("accepted_at", null).is("revoked_at", null),
  ]);
  return <InviteForm myRole={current.role} companyName={current.name} initialRole={role}
    members={((members.data ?? []) as { user_id: string; email: string; full_name: string; role: string }[]).map((m) => ({ id: m.user_id, email: m.email, name: m.full_name, role: m.role }))}
    invites={((invites.data ?? []) as { id: string; email: string; full_name: string | null; created_at: string }[])} />;
}

// Paso N.1b: descuentos, tope del Seguro Social y acumulado del año de una persona (solo dueño y manager)
async function personPay(userId: string, company: { id: string; name: string; logoUrl?: string | null }): Promise<PersonPay> {
  const { supabase, today } = await financeContext();
  const year = Number(today.slice(0, 4));
  const [ded, s, y, co] = await Promise.all([supabase.from("member_deductions").select("*").eq("company_id", company.id).eq("user_id", userId).order("position"), loadPayrollSettings(supabase, company.id), loadPayrollYear(supabase, company.id, year), companyInfo(supabase, company)]);
  return { co, year, cap: capFor(s, year), ytd: y?.people.find((p) => p.user_id === userId)?.wages ?? 0, rates: { ssE: s.ss_employee, ssR: s.ss_employer, mcE: s.medicare_employee, mcR: s.medicare_employer },
    deductions: ((ded.data ?? []) as Deduction[]).map((d) => ({ code: d.code ?? null, name: d.name, kind: d.kind, amount: Number(d.amount) || 0, employer_kind: d.employer_kind ?? "percent", employer_amount: Number(d.employer_amount) || 0 })) };
}

// Paso N.1b: perfil de alguien de cuadrilla sin app. back = de dónde se abrió
export async function CrewMemberPage({ params, searchParams }: { params: { memberId: string }; searchParams: { tab?: string; back?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canSeeCompanyMoney(current.role)) return <NoAccess />;
  if (!/^[0-9a-f-]{36}$/i.test(params.memberId)) notFound();
  const [m, pp, types, jobTypes, pay] = await Promise.all([
    supabase.from("crew_members").select("id, name, phone, crews(name, color)").eq("company_id", current.id).eq("id", params.memberId).is("user_id", null).maybeSingle(),
    supabase.from("crew_member_pay").select("worker_type, pay_type, pay_rate").eq("company_id", current.id).eq("member_id", params.memberId).maybeSingle(),
    supabase.from("crew_member_job_rates").select("job_type_id, amount").eq("company_id", current.id).eq("member_id", params.memberId),
    supabase.from("job_types").select("id, name, is_active").eq("company_id", current.id).order("position").order("name"),
    personPay(params.memberId, current),
  ]);
  if (!m.data) notFound();
  const c = (Array.isArray(m.data.crews) ? m.data.crews[0] : m.data.crews) as { name: string; color: string } | null;
  const person: CrewPerson = { id: m.data.id as string, name: m.data.name as string, phone: (m.data.phone as string | null) ?? null, crew: c?.name ?? "", color: c?.color ?? "#94a3b8",
    worker_type: (pp.data?.worker_type as CrewPerson["worker_type"]) ?? "employee", pay_type: (pp.data?.pay_type as CrewPerson["pay_type"]) ?? null, pay_rate: pp.data?.pay_rate == null ? null : Number(pp.data.pay_rate),
    type_rates: Object.fromEntries((types.data ?? []).map((x) => [x.job_type_id as string, Number(x.amount)])) };
  const tab = searchParams.tab === "ded" || searchParams.tab === "hist" ? searchParams.tab : "pay";
  return <CrewProfile companyId={current.id} person={person} pay={pay} tab={tab} backTo={backOf(searchParams.back) ?? "/dashboard/team"}
    jobTypes={((jobTypes.data ?? []) as { id: string; name: string; is_active: boolean | null }[]).filter((x) => x.is_active !== false).map((x) => ({ id: x.id, name: x.name }))} />;
}
// Solo direcciones conocidas de la app
const backOf = (b?: string) => (b === "payroll" ? "/dashboard/team/payroll" : ["/dashboard/team", "/dashboard/jobs/team", "/dashboard/inventory/team", "/dashboard/settings/users"].includes(b ?? "") ? b! : undefined);

export async function TeamMemberEditPage({ params, searchParams }: { params: { userId: string }; searchParams?: { tab?: string; back?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageTeam(current.role)) return <NoAccess />;
  // Tarifas (Paso 5.10f): dueño y manager. La base de datos no se las da a nadie más.
  // Si falta el SQL 5.10f, el manager no recibe la tarifa general y todo queda como antes (solo el dueño).
  const [{ data }, work, pay, types, typeRates] = await Promise.all([
    supabase.rpc("team_members", { p_company: current.id }),
    supabase.from("member_work_profiles").select("worker_type, can_receive_jobs, business_name").eq("company_id", current.id).eq("user_id", params.userId).maybeSingle(),
    supabase.from("member_pay_rates").select("pay_type, rate, overtime_rate, notes, updated_at, updated_by_name, crew_rate").eq("company_id", current.id).eq("user_id", params.userId).maybeSingle(),
    supabase.from("job_types").select("id, name, is_active, position").eq("company_id", current.id).order("position").order("name"),
    supabase.from("member_job_rates").select("job_type_id, pay_kind, amount, percent_base, crew_amount").eq("company_id", current.id).eq("user_id", params.userId),
  ]);
  const member = ((data ?? []) as Member[]).find((m) => m.user_id === params.userId);
  if (!member) notFound();
  const p = pay.data as PayRate;
  const payroll = canSeeCompanyMoney(current.role) ? await personPay(params.userId, current) : null;
  const tab = (["data", "pay", "ded", "hist", "off"] as const).find((x) => x === searchParams?.tab) ?? "data";
  return <MemberForm payroll={payroll} initialTab={tab} backTo={backOf(searchParams?.back)} canOff={canManageJobs(current.role)} companyId={current.id} member={member} myRole={current.role} isMe={member.user_id === user.id}
    work={(work.data as WorkProfile) ?? null} pay={p ? { ...p, rate: Number(p.rate), overtime_rate: p.overtime_rate == null ? null : Number(p.overtime_rate), crew_rate: p.crew_rate == null ? null : Number(p.crew_rate) } : null}
    workReady={!work.error} typeReady={!typeRates.error}
    jobTypes={((types.data ?? []) as { id: string; name: string; is_active: boolean | null }[]).map((t) => ({ id: t.id, name: t.name, active: t.is_active !== false }))}
    typeRates={((typeRates.error ? [] : typeRates.data) ?? []) as MemberTypeRate[]} />;
}

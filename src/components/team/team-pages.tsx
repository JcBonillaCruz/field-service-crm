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

// =====================================================================
// Team es el mismo en todas las apps; solo cambia la dirección para que el menú
// lateral siga siendo el de la app donde estabas (Finances, Inventory o Jobs).
// =====================================================================
export async function TeamListPage({ searchParams }: { searchParams: { tab?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageTeam(current.role)) return <NoAccess />;
  const canPay = current.role === "owner" || current.role === "manager";
  const [members, invites, vans, work, crewPeople, crewPay, crewTypes, jobTypes] = await Promise.all([
    supabase.rpc("team_members", { p_company: current.id }),
    supabase.from("company_invites").select("id, email, full_name, role, job_title, phone, token, invited_by_name, created_at, expires_at, accepted_at, revoked_at")
      .eq("company_id", current.id).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false }),
    supabase.from("inventory_locations").select("name, assigned_user_id").eq("company_id", current.id).eq("kind", "van").eq("is_active", true),
    supabase.from("member_work_profiles").select("user_id, worker_type, can_receive_jobs").eq("company_id", current.id),
    // Paso 7.6c: gente de cuadrilla sin app (y su pago, solo dueño y manager)
    supabase.from("crew_members").select("id, name, phone, crews(name, color)").eq("company_id", current.id).is("user_id", null).eq("is_active", true).order("name"),
    canPay ? supabase.from("crew_member_pay").select("member_id, worker_type, pay_type, pay_rate").eq("company_id", current.id) : Promise.resolve({ data: [], error: null }),
    canPay ? supabase.from("crew_member_job_rates").select("member_id, job_type_id, amount").eq("company_id", current.id) : Promise.resolve({ data: [], error: null }),
    supabase.from("job_types").select("id, name, is_active").eq("company_id", current.id).order("position").order("name"),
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
      <TeamTabs active="team" showOff={canManageJobs(current.role)} />
      <TeamView companyId={current.id} members={(members.data ?? []) as Member[]} invites={(invites.data ?? []) as Invite[]} vanOf={vanOf} work={workOf}
        me={user.id} myRole={current.role} needsSql={Boolean(members.error || invites.error)} initialTab={searchParams.tab === "invites" ? "invites" : "members"} />
      <CrewPeople companyId={current.id} people={people} canPay={canPay}
        jobTypes={((jobTypes.data ?? []) as { id: string; name: string; is_active: boolean | null }[]).filter((x) => x.is_active !== false).map((x) => ({ id: x.id, name: x.name }))} />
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

export async function TeamMemberEditPage({ params }: { params: { userId: string } }) {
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
  return <MemberForm companyId={current.id} member={member} myRole={current.role} isMe={member.user_id === user.id}
    work={(work.data as WorkProfile) ?? null} pay={p ? { ...p, rate: Number(p.rate), overtime_rate: p.overtime_rate == null ? null : Number(p.overtime_rate), crew_rate: p.crew_rate == null ? null : Number(p.crew_rate) } : null}
    workReady={!work.error} typeReady={!typeRates.error}
    jobTypes={((types.data ?? []) as { id: string; name: string; is_active: boolean | null }[]).map((t) => ({ id: t.id, name: t.name, active: t.is_active !== false }))}
    typeRates={((typeRates.error ? [] : typeRates.data) ?? []) as MemberTypeRate[]} />;
}

import { applyTypePay, loadTypePay } from "@/lib/type-pay";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getJobSettings, getSession } from "@/lib/session";
import type { TeamMember } from "@/lib/jobs";
import type { RawReport } from "@/lib/job-reports";
import type { TimeEntry } from "@/lib/timesheets";
import { FinPeriod, addDaysIso, dayKeyIn, safeTz, tzMidnight } from "@/lib/finance-period";
import { CrewPayEntry, Payroll, PayrollData, buildPayroll, needsPayrollSql, payrollError } from "@/lib/payroll";
import type { Deduction, DeductionMap } from "@/lib/deductions";
import { Liability, loadLiabilities } from "@/lib/payroll-liabilities";
import { PayrollSettings, PayYear, capFor, loadPayrollSettings, loadPayrollYear } from "@/lib/payroll-settings";
import { SupplyCharge, loadSupplyCharges } from "@/lib/crew-supplies";

// Dinero de toda la compañía (Payroll, Finances → Reports): dueño y manager
export const canSeeCompanyMoney = (role: string | null | undefined) => role === "owner" || role === "manager";

// Compañía, zona horaria y primer día de la semana (los mismos de Jobs → Settings)
export async function financeContext() {
  const { supabase, current, user, companies } = await getSession();
  if (!current) return { supabase, current: null, user, companies, tz: "America/Chicago", weekStartsOn: 0, today: "" };
  const { data } = await getJobSettings(current.id);
  const tz = safeTz(data?.timezone as string | undefined, headers().get("x-vercel-ip-timezone"));
  return { supabase, current, user, companies, tz, weekStartsOn: Number(data?.week_starts_on ?? 0) || 0, today: dayKeyIn(tz)(new Date()) };
}

// Los tiempos del periodo. Supabase entrega máximo 1000 filas por llamada: si llega justo a ese tope, se pide por páginas.
async function loadEntries(supabase: SupabaseClient, companyId: string, fromIso: string, toIso: string): Promise<{ entries: TimeEntry[]; ok: boolean }> {
  const args = { p_company: companyId, p_from: fromIso, p_to: toIso };
  const first = await supabase.rpc("timesheet_entries", args);
  if (first.error) return { entries: [], ok: false };
  let list = (Array.isArray(first.data) ? first.data : []) as TimeEntry[];
  if (list.length === 1000) {
    list = [];
    for (let page = 0; page < 40; page++) {
      const r = await supabase.rpc("timesheet_entries", args).order("started_at").order("id").range(page * 1000, page * 1000 + 999);
      if (r.error) break;
      const chunk = (r.data ?? []) as TimeEntry[];
      list.push(...chunk);
      if (chunk.length < 1000) break;
    }
  }
  return { entries: list, ok: true };
}

export type PayrollLoad = { payroll: Payroll | null; team: TeamMember[]; raw: RawReport | null; needsSql: boolean; error: string; timeReady: boolean; deductions: DeductionMap; charges: Record<string, SupplyCharge[]>; liabilities: Liability[]; settings: PayrollSettings; year: PayYear | null };

export async function loadPayroll(supabase: SupabaseClient, companyId: string, range: { from: string; to: string; period: FinPeriod }, tz: string, weekStartsOn: number, o: { liabilities?: boolean; paidOn?: string; kind?: "regular" | "off" | "bonus"; settings?: PayrollSettings } = {}): Promise<PayrollLoad> {
  const fromIso = tzMidnight(range.from, tz).toISOString(), toIso = tzMidnight(addDaysIso(range.to, 1), tz).toISOString();
  const [data, team, time, rep, crew, ded, charges, liab, settings, year] = await Promise.all([
    supabase.rpc("payroll_data", { p_company: companyId, p_from: range.from, p_to: range.to }),
    supabase.rpc("job_team", { p_company: companyId }),
    loadEntries(supabase, companyId, fromIso, toIso),
    supabase.rpc("job_reports", { p_company: companyId, p_from: fromIso, p_to: toIso }),
    // Paso 7.4: miembros de cuadrilla sin app (si no existe el SQL, no pasa nada)
    supabase.rpc("crew_payroll", { p_company: companyId, p_from: range.from, p_to: range.to }).then((r) => r, () => ({ data: null, error: true })),
    // Paso 7.6b: descuentos de cada empleado (sin el SQL, ninguno)
    supabase.from("member_deductions").select("*").eq("company_id", companyId).order("position").then((r) => r, () => ({ data: null, error: true })),
    // Paso 7.6: daños de suministros que se descuentan del pago (sin el SQL, ninguno)
    loadSupplyCharges(supabase, companyId, range.from, range.to).catch(() => ({} as Record<string, SupplyCharge[]>)),
    o.liabilities ? loadLiabilities(supabase, companyId) : Promise.resolve([] as Liability[]),
    o.settings ?? loadPayrollSettings(supabase, companyId),
    // Paso N.1b: lo ya pagado en el año del día de pago (tope del Seguro Social y acumulado)
    loadPayrollYear(supabase, companyId, Number((o.paidOn ?? dayKeyIn(tz)(new Date())).slice(0, 4))),
  ]);
  const deductions: DeductionMap = {};
  for (const d of ((ded.error ? [] : ded.data) ?? []) as (Deduction & { user_id: string })[]) (deductions[d.user_id] ??= []).push({ code: d.code ?? null, name: d.name, kind: d.kind, amount: Number(d.amount) || 0, employer_kind: d.employer_kind ?? "percent", employer_amount: Number(d.employer_amount) || 0 });
  const members = (team.data ?? []) as TeamMember[];
  // Paso 5.10f: pago por tipo de trabajo (si hay reglas guardadas). La mano de obra del reporte queda con ese pago aplicado.
  const raw0 = rep.error ? null : (rep.data as RawReport);
  const typePay = raw0 ? await loadTypePay(supabase, companyId, (raw0.jobs ?? []).filter((j) => j.is_done).map((j) => j.job_id)).catch(() => null) : null;
  const raw = raw0 ? applyTypePay(raw0, typePay) : null;
  if (data.error) return { payroll: null, team: members, raw, needsSql: needsPayrollSql(data.error), error: payrollError(data.error), timeReady: time.ok, deductions, charges, liabilities: liab, settings, year };
  const d = (data.data ?? { rates: [], payments: [] }) as PayrollData;
  const payroll = buildPayroll({
    team: members, rates: d.rates ?? [], payments: d.payments ?? [], entries: time.entries, raw,
    from: range.from, to: range.to, period: range.period, weekStartsOn, dayKey: dayKeyIn(tz), now: Date.now(), typePay,
    ot: { after: settings.ot_after, mult: settings.ot_mult }, kind: o.kind,
    ss: (uid) => { const cap = capFor(settings, year?.year ?? 0); return cap ? { cap, ytd: year?.people.find((p) => p.user_id === uid)?.wages ?? 0 } : null; },
    deductions, charges: Object.fromEntries(Object.entries(charges).map(([k, l]) => [k, l.map((c) => ({ name: c.supply_name, amount: c.amount }))])),
    crew: crew.error ? [] : ((crew.data ?? []) as CrewPayEntry[]),
  });
  return { payroll, team: members, raw, needsSql: false, error: "", timeReady: time.ok, deductions, charges, liabilities: liab, settings, year };
}

// Paso N.1b: nombre, logo y dirección para los recibos y reportes
export async function companyInfo(sb: SupabaseClient, current: { id: string; name: string; logoUrl?: string | null }) {
  const { data } = await sb.from("sales_prefs").select("logo_url, org_info").eq("company_id", current.id).maybeSingle();
  return { id: current.id, name: current.name, logo: (data?.logo_url as string | null | undefined) ?? current.logoUrl ?? null, address: ((data?.org_info ?? {}) as { address?: string }).address ?? "" };
}

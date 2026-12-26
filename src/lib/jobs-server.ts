import type { SupabaseClient } from "@supabase/supabase-js";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import { ChecklistTemplate, DEFAULT_SETTINGS, JobSettings, JobTag, JobType, TeamMember } from "@/lib/jobs";

type SettingsRes = { data: unknown; error: unknown };
// Jobs: siempre en vivo (el calendario cambia todo el día)
// Ojo: también la usa una ventana del navegador (NewJobHost), así que nada de React cache aquí
export async function loadJobBasics(supabase: SupabaseClient, companyId: string, settingsQ?: PromiseLike<SettingsRes>) {
  // Velocidad (10 dic): ajustes, tipos, etiquetas, equipo y plantillas en UNA sola tanda (antes: ajustes primero, luego lo demás)
  const all = (given?: PromiseLike<SettingsRes>) => Promise.all([
    given ?? (supabase.from("job_settings").select("*").eq("company_id", companyId).maybeSingle() as PromiseLike<SettingsRes>),
    supabase.from("job_types").select("id, name, color, default_duration_min, form_kind, form_def_id, permit, permit_kind, position, is_active").eq("company_id", companyId).order("position").order("name"),
    supabase.from("job_tags").select("id, name, color").eq("company_id", companyId).order("name"),
    supabase.rpc("job_team", { p_company: companyId }),
    supabase.from("job_checklist_templates").select("id, name, job_type_id, items").eq("company_id", companyId).order("name"),
  ]);
  // V.8 (26 dic): las cinco cosas en UNA llamada. Abrir muchas consultas juntas tras un rato sin uso trababa la base.
  const one = async () => {
    const { data, error } = await supabase.rpc("job_basics_page", { p_company: companyId });
    if (error || !data) return null;
    const d = data as Record<"types" | "tags" | "team" | "templates", unknown[]> & { settings: unknown };
    const ok = <T,>(data: T) => ({ data, error: null });
    return [ok(d.settings), ok(d.types), ok(d.tags), ok(d.team), ok(d.templates)] as unknown as Awaited<ReturnType<typeof all>>;
  };
  let [settings, types, tags, team, templates] = (await one()) ?? await all(settingsQ);
  // Compañía nueva: crea ajustes, tipos y etiquetas la primera vez (y vuelve a leer)
  if (!settings.error && !settings.data) {
    await supabase.rpc("job_ensure_setup", { p_company: companyId });
    [settings, types, tags, team, templates] = await all();
  }
  const s = (settings.data ?? {}) as Partial<JobSettings>;
  return {
    needsSql: Boolean(settings.error || types.error),
    settings: {
      ...DEFAULT_SETTINGS, ...s, company_id: companyId,
      day_start: String(s.day_start ?? DEFAULT_SETTINGS.day_start).slice(0, 5),
      day_end: String(s.day_end ?? DEFAULT_SETTINGS.day_end).slice(0, 5),
      cal_start: String(s.cal_start ?? DEFAULT_SETTINGS.cal_start).slice(0, 5),
      cal_end: String(s.cal_end ?? DEFAULT_SETTINGS.cal_end).slice(0, 5),
      business_days: Array.isArray(s.business_days) ? s.business_days.map(Number) : DEFAULT_SETTINGS.business_days,
      after_hours_fee: Number(s.after_hours_fee ?? 0),
    } as JobSettings,
    types: (types.data ?? []) as JobType[],
    tags: (tags.data ?? []) as JobTag[],
    team: (team.data ?? []) as TeamMember[],
    templates: (templates.data ?? []) as ChecklistTemplate[],
  };
}

export async function loadCustomerOptions(supabase: SupabaseClient, companyId: string): Promise<PayerOption[]> {
  const { data } = await supabase.from("customers").select("id, display_name, nickname, company_name, email, phone").eq("company_id", companyId).order("display_name").limit(5000);
  return (data ?? []) as PayerOption[];
}

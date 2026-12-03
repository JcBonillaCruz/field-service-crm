"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Roster, RosterMember, crewError } from "@/lib/crews";

// =====================================================================
// Paso 7.4 · Asistencia de la cuadrilla en una visita.
// La encargada (o la oficina) marca quién vino y cuántas horas trabajó cada uno — sobre todo
// los que no tienen app. Esas horas son las que cobran en Payroll. Sin cuadrilla no se muestra nada.
// =====================================================================
const initialsOf = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

export default function CrewAttendance({ visitId, readOnly = false, onToast }: { visitId: string | null | undefined; readOnly?: boolean; onToast?: (m: string) => void }) {
  const t = useTranslations("crewAtt");
  const [roster, setRoster] = useState<Roster | null>(null);
  const [hours, setHours] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string>("");

  const load = useCallback(async () => {
    if (!visitId) return setRoster(null);
    const { data, error } = await createClient().rpc("crew_visit_roster", { p_visit: visitId });
    if (error || !data) return setRoster(null);
    const r = data as Roster;
    setRoster(r);
    setHours(Object.fromEntries(r.members.map((m) => [m.id, m.hours == null ? "" : String(Number(m.hours))])));
  }, [visitId]);
  useEffect(() => { load(); }, [load]);

  if (!roster || !visitId) return null;
  const can = roster.can_mark && !readOnly;
  const present = roster.members.filter((m) => m.present).length;

  async function mark(m: RosterMember, value: boolean | null, h?: string) {
    if (!can || !visitId) return;
    const hrs = h ?? hours[m.id] ?? "";
    const n = hrs.trim() === "" ? null : Number(hrs);
    if (n != null && !(n >= 0 && n <= 24)) return onToast?.(t("eHours"));
    setBusy(m.id);
    const { error } = await createClient().rpc("crew_attendance_set", { p_visit: visitId, p_member: m.id, p_present: value, p_hours: value ? n : null, p_note: null });
    setBusy("");
    if (error) return onToast?.(t(`e.${crewError(error)}`));
    await load();
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: roster.crew.color }} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold text-[#0b1f3a]">{t("title", { name: roster.crew.name })}</h3>
          <p className="truncate text-[12.5px] text-slate-500">{roster.crew.lead_name ? t("leadIs", { name: roster.crew.lead_name }) : t("noLead")}</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#e9f7f4] px-2.5 py-0.5 text-[12px] font-semibold text-[#0f766e]">{t("count", { a: present, b: roster.members.length })}</span>
      </div>
      {can && <p className="mt-2 text-[12.5px] text-slate-500">{t("hint")}</p>}
      <ul className="mt-3 divide-y divide-slate-100">
        {roster.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${m.has_app ? "bg-[#cdeee6] text-[#0f766e]" : "bg-slate-200 text-slate-600"}`}>{initialsOf(m.name)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-[#0b1f3a]">{m.name}{m.is_lead && <span className="ml-1.5 rounded-full bg-[#fff4ec] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#c2410c]">{t("lead")}</span>}</p>
              <p className="truncate text-[12px] text-slate-400">{m.has_app ? t("withApp") : t("noApp")}{m.marked_by_name ? ` · ${t("markedBy", { name: m.marked_by_name })}` : ""}</p>
            </div>
            <div className="flex items-center gap-1.5">
              {m.present && (
                <label className="flex items-center gap-1">
                  <input value={hours[m.id] ?? ""} disabled={!can} inputMode="decimal" placeholder="0"
                    onChange={(e) => setHours((h) => ({ ...h, [m.id]: e.target.value.replace(/[^\d.]/g, "") }))}
                    onBlur={() => { if ((hours[m.id] ?? "") !== (m.hours == null ? "" : String(Number(m.hours)))) mark(m, true); }}
                    className="h-8 w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 text-right text-[13.5px] tabular-nums text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white disabled:opacity-70" aria-label={t("hours")} />
                  <span className="text-[12px] text-slate-500">h</span>
                </label>
              )}
              <div className="flex overflow-hidden rounded-lg ring-1 ring-slate-200">
                <button type="button" disabled={!can || busy === m.id} onClick={() => mark(m, m.present === true ? null : true)} aria-pressed={m.present === true}
                  className={`h-8 whitespace-nowrap px-2.5 text-[12.5px] font-semibold transition-colors ${m.present === true ? "bg-[#0f766e] text-white" : "bg-white text-slate-600 hover:bg-[#e9f7f4]"} disabled:cursor-default`}>{t("present")}</button>
                <button type="button" disabled={!can || busy === m.id} onClick={() => mark(m, m.present === false ? null : false)} aria-pressed={m.present === false}
                  className={`h-8 whitespace-nowrap border-l border-slate-200 px-2.5 text-[12.5px] font-semibold transition-colors ${m.present === false ? "bg-[#fee2e2] text-[#b91c1c]" : "bg-white text-slate-600 hover:bg-red-50"} disabled:cursor-default`}>{t("absent")}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import type { TeamMember } from "@/lib/jobs";
import { receivesJobs } from "@/lib/jobs";
import { CREW_COLORS, CrewPay, CrewPayType, CrewWithMembers, crewError } from "@/lib/crews";
import SelectMenu from "@/components/ui/SelectMenu";
import { TechDot } from "@/components/jobs/EventBar";
import { Toast } from "@/components/sales/SalesBits";

// =====================================================================
// Paso 7.4 · Jobs → Cuadrillas (solo limpieza)
// Tarjetas por cuadrilla (encargada, miembros con y sin app). Crear/editar en una ventana emergente.
// Al guardar, las visitas que vienen de esa cuadrilla toman a sus miembros con app y se avisa a los nuevos.
// =====================================================================
const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";
const initialsOf = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

export function CrewArt({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="13" fill="#e9f7f4" />
      <circle cx="16" cy="19" r="5" fill="#fff" stroke="#0f766e" strokeWidth="1.8" />
      <circle cx="32" cy="19" r="5" fill="#fff" stroke="#0f766e" strokeWidth="1.8" />
      <path d="M7.5 34a8.5 8.5 0 0 1 17 0" fill="#cdeee6" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M23.5 34a8.5 8.5 0 0 1 17 0" fill="#cdeee6" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="24" cy="13.5" r="5.5" fill="#e8713a" />
      <path d="M21.6 13.6l1.6 1.6 3.3-3.3" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type Draft = {
  id: string | null; name: string; color: string; lead_id: string; notes: string;
  appIds: string[];
  others: { id: string | null; name: string; phone: string; worker_type: "employee" | "subcontractor"; pay_type: CrewPayType | ""; pay_rate: string }[];
};

export default function CrewsWorkspace({ companyId, crews, needsSql, team, pays, canSeePay, openNew }: {
  companyId: string; crews: CrewWithMembers[]; needsSql: boolean; team: TeamMember[]; pays: CrewPay[]; canSeePay: boolean; openNew: boolean;
}) {
  const t = useTranslations("crews");
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 2800); return () => clearTimeout(tm); } }, [toast]);

  const byId = useMemo(() => new Map(team.map((m) => [m.user_id, m])), [team]);
  const payOf = useMemo(() => new Map(pays.map((p) => [p.member_id, p])), [pays]);
  const usable = useMemo(() => team.filter((m) => receivesJobs(m)), [team]);
  const inCrew = useMemo(() => {
    const map = new Map<string, string>();
    crews.forEach((c) => c.members.forEach((m) => { if (m.is_active && m.user_id) map.set(m.user_id, c.name); }));
    return map;
  }, [crews]);

  function blank(): Draft {
    const used = new Set(crews.map((c) => c.color));
    return { id: null, name: "", color: CREW_COLORS.find((c) => !used.has(c)) ?? CREW_COLORS[0], lead_id: "", notes: "", appIds: [], others: [] };
  }
  useEffect(() => { if (openNew && !needsSql) { setDraft(blank()); router.replace("/dashboard/jobs/crews"); } }, [openNew]); // eslint-disable-line react-hooks/exhaustive-deps

  function edit(c: CrewWithMembers) {
    const act = c.members.filter((m) => m.is_active);
    setDraft({
      id: c.id, name: c.name, color: c.color, lead_id: c.lead_id ?? "", notes: c.notes ?? "",
      appIds: act.filter((m) => m.user_id).map((m) => m.user_id as string),
      others: act.filter((m) => !m.user_id).map((m) => {
        const p = payOf.get(m.id);
        return { id: m.id, name: m.name ?? "", phone: m.phone ?? "", worker_type: p?.worker_type ?? "employee", pay_type: p?.pay_type ?? "", pay_rate: p?.pay_rate == null ? "" : String(p.pay_rate) };
      }),
    });
  }

  async function remove(c: CrewWithMembers) {
    if (!(await askConfirm({ title: t("delQ", { name: c.name }), message: t("delMsg"), confirmLabel: t("delete"), tone: "danger" }))) return;
    const { error } = await createClient().from("crews").delete().eq("id", c.id);
    if (error) return setToast(t(`e.${crewError(error)}`));
    setToast(t("deleted")); router.refresh();
  }

  async function save() {
    if (!draft) return;
    const d = draft;
    if (!d.name.trim()) return setToast(t("e.name"));
    const lead = d.lead_id && d.appIds.includes(d.lead_id) ? d.lead_id : d.appIds[0] ?? "";
    const others = d.others.filter((o) => o.name.trim());
    if (others.some((o) => o.pay_type && !(Number(o.pay_rate) >= 0 && o.pay_rate.trim() !== ""))) return setToast(t("e.rate"));
    setBusy(true);
    const sb = createClient();
    try {
      const row = { company_id: companyId, name: d.name.trim(), color: d.color, lead_id: lead || null, notes: d.notes.trim() || null, updated_at: new Date().toISOString() };
      let crewId = d.id;
      const before = d.id ? crews.find((c) => c.id === d.id) : null;
      if (crewId) {
        const { error } = await sb.from("crews").update(row).eq("id", crewId);
        if (error) throw error;
      } else {
        const { data, error } = await sb.from("crews").insert({ ...row, position: crews.length }).select("id").single();
        if (error) throw error;
        crewId = (data as { id: string }).id;
      }
      // Miembros con app: se desactivan (no se borran) para no perder su historial de asistencia
      const oldApp = (before?.members ?? []).filter((m) => m.user_id);
      for (const m of oldApp) if (!d.appIds.includes(m.user_id as string) && m.is_active) await sb.from("crew_members").update({ is_active: false }).eq("id", m.id);
      for (let i = 0; i < d.appIds.length; i++) {
        const uid = d.appIds[i];
        const ex = oldApp.find((m) => m.user_id === uid);
        if (ex) await sb.from("crew_members").update({ is_active: true, position: i }).eq("id", ex.id);
        else { const { error } = await sb.from("crew_members").insert({ company_id: companyId, crew_id: crewId, user_id: uid, position: i }); if (error) throw error; }
      }
      // Miembros sin app
      const oldOthers = (before?.members ?? []).filter((m) => !m.user_id && m.is_active);
      for (const m of oldOthers) if (!others.some((o) => o.id === m.id)) await sb.from("crew_members").update({ is_active: false }).eq("id", m.id);
      for (let i = 0; i < others.length; i++) {
        const o = others[i];
        const base = { name: o.name.trim(), phone: o.phone.trim() || null, position: 100 + i, is_active: true };
        let mid = o.id;
        if (mid) { const { error } = await sb.from("crew_members").update(base).eq("id", mid); if (error) throw error; }
        else {
          const { data, error } = await sb.from("crew_members").insert({ ...base, company_id: companyId, crew_id: crewId }).select("id").single();
          if (error) throw error;
          mid = (data as { id: string }).id;
        }
        if (canSeePay) {
          const { error } = await sb.from("crew_member_pay").upsert({ member_id: mid, company_id: companyId, worker_type: o.worker_type, pay_type: o.pay_type || null, pay_rate: o.pay_type ? Number(o.pay_rate) : null, updated_at: new Date().toISOString() });
          if (error) throw error;
        }
      }
      // Las visitas que vienen toman a la cuadrilla nueva; a quien entra se le avisa
      if (d.id) {
        const added = d.appIds.filter((u) => !oldApp.some((m) => m.user_id === u && m.is_active));
        const { data: jobs } = await sb.rpc("crew_sync_visits", { p_crew: crewId });
        if (added.length) for (const jobId of ((jobs ?? []) as string[]).slice(0, 40)) {
          fetch("/api/jobs/notify", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, assigned: added }) }).catch(() => null);
        }
      }
      setDraft(null); setToast(t("saved")); router.refresh();
    } catch (e) {
      setToast(t(`e.${crewError(e as { message?: string; code?: string })}`));
    } finally { setBusy(false); }
  }

  const active = crews.filter((c) => c.is_active);
  return (
    <div className="min-h-full bg-[#f4f6f8] px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <CrewArt />
          <div className="min-w-0">
            <h1 className="truncate text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{t("pageTitle")}</h1>
            <p className="text-[13.5px] text-slate-500">{t("pageSub")}</p>
          </div>
        </div>
        {!needsSql && (
          <button type="button" onClick={() => setDraft(blank())}
            className="group/n inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[15px] font-semibold text-white shadow-sm shadow-[#0f766e]/30 transition-all hover:-translate-y-0.5 hover:bg-[#0c5f59]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover/n:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("add")}
          </button>
        )}
      </div>
      {needsSql && <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{t("e.sql")}</p>}

      {!needsSql && active.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto w-fit"><CrewArt size={52} /></div>
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{t("empty")}</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{t("emptySub")}</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {active.map((c) => {
            const act = c.members.filter((m) => m.is_active);
            const app = act.filter((m) => m.user_id), noApp = act.filter((m) => !m.user_id);
            const lead = c.lead_id ? byId.get(c.lead_id) : null;
            return (
              <div key={c.id} className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 pl-5 transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(11,31,58,0.08)]">
                <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: c.color }} />
                <button type="button" onClick={() => edit(c)} className="absolute inset-0 rounded-2xl" aria-label={t("editQ", { name: c.name })} />
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15.5px] font-semibold text-[#0b1f3a]">{c.name}</p>
                    <p className="truncate text-[13px] text-slate-500">{t("countLine", { n: act.length, a: app.length })}</p>
                  </div>
                  <div className="relative z-10 flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => edit(c)} aria-label={t("edit")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-all hover:-rotate-12 hover:scale-110 hover:bg-[#e9f7f4] hover:text-[#0f766e]">
                      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
                    </button>
                    <button type="button" onClick={() => remove(c)} aria-label={t("delete")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600">
                      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#f7faf9] px-3 py-2 ring-1 ring-slate-100">
                  {lead ? <TechDot t={{ ...lead, name: lead.full_name }} size={26} ring={false} /> : <span className="h-[26px] w-[26px] rounded-full border border-dashed border-slate-300" />}
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">{t("lead")}</p>
                    <p className="truncate text-[13.5px] font-medium text-[#0b1f3a]">{lead?.full_name ?? t("noLead")}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {app.map((m) => { const tm = byId.get(m.user_id as string); return (
                    <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full bg-white py-0.5 pl-0.5 pr-2.5 text-[12.5px] text-[#0b1f3a] ring-1 ring-slate-200">
                      {tm ? <TechDot t={tm} size={20} ring={false} /> : null}{tm?.full_name ?? t("former")}
                    </span>); })}
                  {noApp.map((m) => (
                    <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-2.5 text-[12.5px] text-slate-600 ring-1 ring-slate-200">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-300 text-[9px] font-semibold text-white">{initialsOf(m.name ?? "")}</span>
                      {m.name}<span className="text-[11px] text-slate-400">· {t("noApp")}</span>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {draft && (
        <CrewEditor draft={draft} setDraft={setDraft} usable={usable} byId={byId} inCrew={inCrew} canSeePay={canSeePay} busy={busy}
          onClose={() => setDraft(null)} onSave={save} />
      )}
      <Toast text={toast} />
    </div>
  );
}

function CrewEditor({ draft, setDraft, usable, byId, inCrew, canSeePay, busy, onClose, onSave }: {
  draft: Draft; setDraft: (d: Draft) => void; usable: TeamMember[]; byId: Map<string, TeamMember>; inCrew: Map<string, string>;
  canSeePay: boolean; busy: boolean; onClose: () => void; onSave: () => void;
}) {
  const t = useTranslations("crews");
  const [q, setQ] = useState("");
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const pool = useMemo(() => {
    const extra = draft.appIds.filter((id) => !usable.some((m) => m.user_id === id)).map((id) => byId.get(id)).filter(Boolean) as TeamMember[];
    const all = [...usable, ...extra];
    const s = q.trim().toLowerCase();
    const sel = all.filter((m) => draft.appIds.includes(m.user_id));
    const rest = all.filter((m) => !draft.appIds.includes(m.user_id) && (!s || m.full_name.toLowerCase().includes(s)));
    return { sel, rest: all.length > 10 ? rest.slice(0, s ? 15 : 8) : rest, many: all.length > 10 };
  }, [usable, byId, draft.appIds, q]);

  const toggle = (id: string) => {
    const on = draft.appIds.includes(id);
    const appIds = on ? draft.appIds.filter((x) => x !== id) : [...draft.appIds, id];
    set({ appIds, lead_id: on && draft.lead_id === id ? "" : !draft.lead_id && !on ? id : draft.lead_id });
  };
  const setOther = (i: number, p: Partial<Draft["others"][number]>) => set({ others: draft.others.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const leadOptions = [{ value: "", label: t("pickLead") }, ...draft.appIds.map((id) => ({ value: id, label: byId.get(id)?.full_name ?? t("former") }))];
  const payOpts = [{ value: "", label: t("pay.none") }, { value: "hourly", label: t("pay.hourly") }, { value: "percent", label: t("pay.percent") }, { value: "per_job", label: t("pay.per_job") }];
  const typeOpts = [{ value: "employee", label: t("employee") }, { value: "subcontractor", label: t("subcontractor") }];

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0b1f3a]/35 sm:items-start sm:p-6 sm:pt-12 animate-[bp-fade_0.15s_ease-out]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={draft.id ? t("editTitle") : t("newTitle")}
        className="flex max-h-[94dvh] w-full max-w-[720px] flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.3)] animate-[bp-pop-in_0.2s_ease-out] sm:max-h-[88dvh] sm:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <CrewArt size={36} />
          <h2 className="min-w-0 flex-1 truncate text-[17px] font-bold text-[#0b1f3a]">{draft.id ? t("editTitle") : t("newTitle")}</h2>
          <button type="button" onClick={onClose} aria-label={t("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-transform hover:rotate-90 hover:bg-red-50 hover:text-red-600">✕</button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("name")}</span>
              <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("namePh")} className={fld} autoFocus />
            </label>
            <div>
              <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("color")}</span>
              <div className="flex h-10 items-center gap-1.5">
                {CREW_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => set({ color: c })} aria-label={c} aria-pressed={draft.color === c}
                    className={`h-6 w-6 rounded-full transition-transform hover:scale-110 ${draft.color === c ? "ring-2 ring-offset-2 ring-[#0b1f3a]/40" : ""}`} style={{ background: c }} />
                ))}
              </div>
            </div>
          </div>

          <section>
            <p className="text-[13px] font-semibold text-slate-600">{t("appMembers")}</p>
            <p className="mb-2 text-[12.5px] text-slate-500">{t("appMembersHint")}</p>
            {pool.many && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className={`${fld} mb-2`} />}
            {usable.length === 0 && !draft.appIds.length ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-500">{t("noCollabs")}</p> : (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {[...pool.sel, ...pool.rest].map((m) => {
                  const on = draft.appIds.includes(m.user_id), other = inCrew.get(m.user_id);
                  return (
                    <button key={m.user_id} type="button" onClick={() => toggle(m.user_id)} aria-pressed={on}
                      className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-left ring-1 transition-colors ${on ? "bg-[#eef6ff] ring-[#bfdbfe]" : "bg-white ring-slate-200 hover:bg-slate-50"}`}>
                      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300 bg-white"}`}>
                        {on && <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-6.5" /></svg>}
                      </span>
                      <TechDot t={m} size={24} ring={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-[#0b1f3a]">{m.full_name}</span>
                        {other && other !== draft.name && <span className="block truncate text-[11.5px] text-slate-400">{t("alsoIn", { crew: other })}</span>}
                      </span>
                      {on && draft.lead_id === m.user_id && <span className="shrink-0 rounded-full bg-[#fff4ec] px-2 py-0.5 text-[11px] font-semibold text-[#c2410c]">{t("lead")}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {draft.appIds.length > 0 && (
            <label className="block max-w-sm">
              <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("lead")}</span>
              <SelectMenu value={draft.lead_id && draft.appIds.includes(draft.lead_id) ? draft.lead_id : ""} options={leadOptions} onChange={(v) => set({ lead_id: v })} ariaLabel={t("lead")} />
              <span className="mt-1 block text-[12.5px] text-slate-500">{t("leadHint")}</span>
            </label>
          )}

          <section>
            <p className="text-[13px] font-semibold text-slate-600">{t("otherMembers")}</p>
            <p className="mb-2 text-[12.5px] text-slate-500">{canSeePay ? t("otherHintPay") : t("otherHint")}</p>
            <div className="space-y-2">
              {draft.others.map((o, i) => (
                <div key={o.id ?? `n${i}`} className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-100">
                  <div className="flex items-center gap-2">
                    <input value={o.name} onChange={(e) => setOther(i, { name: e.target.value })} placeholder={t("memberName")} className={`${fld} bg-white`} />
                    <input value={o.phone} onChange={(e) => setOther(i, { phone: e.target.value })} placeholder={t("phone")} inputMode="tel" className={`${fld} hidden max-w-[11rem] bg-white sm:block`} />
                    <button type="button" onClick={() => set({ others: draft.others.filter((_, j) => j !== i) })} aria-label={t("remove")}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-500 transition-transform hover:rotate-90 hover:bg-red-100">
                      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
                    </button>
                  </div>
                  <input value={o.phone} onChange={(e) => setOther(i, { phone: e.target.value })} placeholder={t("phone")} inputMode="tel" className={`${fld} mt-2 bg-white sm:hidden`} />
                  {canSeePay && (
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_7.5rem]">
                      <SelectMenu value={o.worker_type} options={typeOpts} onChange={(v) => setOther(i, { worker_type: v as "employee" | "subcontractor" })} ariaLabel={t("workerType")} />
                      <SelectMenu value={o.pay_type} options={payOpts} onChange={(v) => setOther(i, { pay_type: v as CrewPayType | "" })} ariaLabel={t("payHow")} />
                      {o.pay_type && (
                        <div className="relative col-span-2 sm:col-span-1">
                          {o.pay_type !== "percent" && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">$</span>}
                          <input value={o.pay_rate} onChange={(e) => setOther(i, { pay_rate: e.target.value.replace(/[^\d.]/g, "") })} inputMode="decimal"
                            placeholder={o.pay_type === "percent" ? "%" : "0.00"} className={`${fld} bg-white ${o.pay_type !== "percent" ? "pl-6" : ""}`} aria-label={t("rate")} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <button type="button" onClick={() => set({ others: [...draft.others, { id: null, name: "", phone: "", worker_type: "employee", pay_type: "", pay_rate: "" }] })}
                className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-[#0f766e] hover:underline">
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("addOther")}
              </button>
            </div>
          </section>

          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("notes")}</span>
            <textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} className={`${fld} h-auto resize-y py-2`} />
          </label>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className="h-9 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-slate-600 hover:border-slate-300">{t("cancel")}</button>
          <button type="button" onClick={onSave} disabled={busy || !draft.name.trim()}
            className="h-9 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[13.5px] font-semibold text-white shadow-sm transition-all hover:-translate-y-px hover:bg-[#0d6560] disabled:translate-y-0 disabled:opacity-50">{busy ? t("saving") : t("save")}</button>
        </div>
      </div>
    </div>
  );
}


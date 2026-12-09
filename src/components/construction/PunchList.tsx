"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { tinyDay, todayStr } from "@/lib/construction-projects";
import { PUNCH_COLOR, PUNCH_COLS, PUNCH_KINDS, PUNCH_STATUS, PunchItem, PunchKind, PunchStatus, normalizePunch } from "@/lib/construction-site";
import SelectMenu from "@/components/ui/SelectMenu";
import AutoTextarea from "@/components/ui/AutoTextarea";
import { OutlineTag } from "@/components/AppIcons";
import { Icon, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import { SitePhotoStrip } from "@/components/construction/SitePhotos";

// =====================================================================
// Paso C.8 · Quejas del cliente y punch list del proyecto
//   Queja = lo que reportó el cliente. Punch = lo que falta corregir antes de entregar (recorrido final).
//   Abierta (rojo) → Corrigiendo (naranja) → Resuelta (verde). Al tocar una, se edita abajo (sin ventana flotante).
// =====================================================================

type Ctx = { companyId: string; projectId: string; actor: string; me: string; canManage: boolean; stages: { id: string; name: string }[] };
type Draft = { id: string | null; kind: PunchKind; title: string; detail: string; stage_id: string; responsible: string; status: PunchStatus };

function Circles<T extends string>({ values, value, onChange, color, label }: { values: readonly T[]; value: T; onChange: (v: T) => void; color: (v: T) => string; label: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {values.map((v) => {
        const on = v === value;
        return (
          <button key={v} type="button" onClick={() => onChange(v)} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: color(v), background: on ? color(v) : "#fff" }}>
              {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </span>
            {label(v)}
          </button>
        );
      })}
    </div>
  );
}

export default function PunchList({ ctx, items, onItems, onToast }: { ctx: Ctx; items: PunchItem[]; onItems: (x: PunchItem[]) => void; onToast: (m: string) => void }) {
  const t = useTranslations("csite");
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const stageName = (id: string | null) => { const i = ctx.stages.findIndex((s) => s.id === id); return i >= 0 ? `${i + 1} · ${ctx.stages[i].name}` : ""; };
  const punch = items.filter((x) => x.kind === "punch");
  const openN = items.filter((x) => x.status !== "done").length;
  const list = items.filter((x) => showDone || x.status !== "done")
    .sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || (a.kind === "complaint" ? -1 : 1) - (b.kind === "complaint" ? -1 : 1) || b.reported_on.localeCompare(a.reported_on));

  function open(x: PunchItem | null, kind: PunchKind = "punch") {
    if (x && d?.id === x.id) { setD(null); return; }
    setD(x ? { id: x.id, kind: x.kind, title: x.title, detail: x.detail, stage_id: x.stage_id ?? "", responsible: x.responsible, status: x.status }
      : { id: null, kind, title: "", detail: "", stage_id: "", responsible: "", status: "open" });
    requestAnimationFrame(() => document.getElementById("punch-editor")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }
  const set = (x: Partial<Draft>) => d && setD({ ...d, ...x });

  async function save() {
    if (!d) return;
    if (!d.title.trim()) { onToast(t("e.title")); return; }
    setBusy(true);
    const old = d.id ? items.find((x) => x.id === d.id) : null;
    const row = {
      kind: d.kind, title: d.title.trim(), detail: d.detail.trim() || null, stage_id: d.stage_id || null, responsible: d.responsible.trim() || null, status: d.status,
      resolved_on: d.status === "done" ? old?.resolved_on ?? todayStr() : null,
    };
    const sb = createClient();
    const res = d.id
      ? await sb.from("construction_punch").update(row).eq("id", d.id).select(PUNCH_COLS).single()
      : await sb.from("construction_punch").insert({ ...row, company_id: ctx.companyId, project_id: ctx.projectId, created_by_name: ctx.actor }).select(PUNCH_COLS).single();
    setBusy(false);
    if (res.error || !res.data) { onToast(t("e.save")); return; }
    const saved = normalizePunch(res.data as Record<string, unknown>);
    onItems(d.id ? items.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...items]);
    onToast(saved.status === "done" ? t("punchDone") : t("saved"));
    // Nueva: se queda abierta para poder agregarle fotos
    if (!d.id) setD({ ...d, id: saved.id }); else setD(null);
  }
  async function quick(x: PunchItem, status: PunchStatus) {
    const { data, error } = await createClient().from("construction_punch").update({ status, resolved_on: status === "done" ? todayStr() : null }).eq("id", x.id).select(PUNCH_COLS).single();
    if (error || !data) { onToast(t("e.save")); return; }
    const saved = normalizePunch(data as Record<string, unknown>);
    onItems(items.map((y) => (y.id === saved.id ? saved : y)));
  }
  async function remove() {
    if (!d?.id || !(await confirmDelete({ title: t("delPunchQ", { name: d.title }) }))) return;
    const { error } = await createClient().from("construction_punch").delete().eq("id", d.id);
    if (error) { onToast(t("e.save")); return; }
    onItems(items.filter((x) => x.id !== d.id)); setD(null);
  }

  return (
    <div id="punch" className={`${card} scroll-mt-4 px-4 py-4 sm:px-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-[#0b1f3a]">{t("punchTitle")}
            {openN > 0 ? <OutlineTag tone="red">{t("openN", { n: openN })}</OutlineTag> : items.length > 0 ? <OutlineTag tone="green">{t("allResolved")}</OutlineTag> : null}</h2>
          <p className="text-[12px] text-[#5b6b80]">{punch.length ? t("punchProgress", { n: punch.filter((x) => x.status === "done").length, m: punch.length }) : t("punchHint")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => open(null, "complaint")}><Icon d="M12 8v4M12 16h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />{t("addComplaint")}</button>
          <button type="button" className={btnPri} onClick={() => open(null, "punch")}><Icon d="M12 5v14M5 12h14" />{t("addPunch")}</button>
        </div>
      </div>

      {items.length === 0 && !d && <p className="mt-3 text-[13px] text-[#94a3b8]">{t("punchEmpty")}</p>}
      <div className="mt-2 flex flex-col">
        {list.map((x) => (
          <div key={x.id} className={`flex items-start gap-3 border-t border-[#eef2f4] py-2.5 ${d?.id === x.id ? "bg-[#f3fbf8]" : ""}`}>
            <button type="button" aria-label={x.status === "done" ? t("reopen") : t("markResolved")} title={x.status === "done" ? t("reopen") : t("markResolved")}
              onClick={() => quick(x, x.status === "done" ? "open" : "done")}
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors hover:bg-[#ecfdf5]"
              style={{ borderColor: PUNCH_COLOR[x.status], background: x.status === "done" ? "#059669" : "#fff" }}>
              {x.status === "done" && <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </button>
            <button type="button" onClick={() => open(x)} className="min-w-0 flex-1 text-left">
              <span className="flex flex-wrap items-center gap-1.5">
                <b className={`text-[13.5px] ${x.status === "done" ? "text-[#94a3b8] line-through" : "text-[#0b1f3a]"}`}>{x.title}</b>
                <OutlineTag tone={x.kind === "complaint" ? "orange" : "gray"}>{t(`kind.${x.kind}`)}</OutlineTag>
                {x.status === "fixing" && <OutlineTag tone="orange">{t("ps.fixing")}</OutlineTag>}
              </span>
              <span className="mt-0.5 block truncate text-[11.5px] text-[#5b6b80]">
                {[stageName(x.stage_id), x.responsible ? t("resp", { name: x.responsible }) : "", t("reportedOn", { d: tinyDay(x.reported_on) }), x.resolved_on ? t("resolvedOn", { d: tinyDay(x.resolved_on) }) : ""].filter(Boolean).join(" · ")}
              </span>
            </button>
          </div>
        ))}
      </div>
      {items.some((x) => x.status === "done") && (
        <button type="button" onClick={() => setShowDone((v) => !v)} className="mt-2 text-[12.5px] font-bold text-[#0f766e] hover:underline">{showDone ? t("hideResolved") : t("showResolved", { n: items.filter((x) => x.status === "done").length })}</button>
      )}

      {d && (
        <div id="punch-editor" className="mt-3 rounded-2xl border-2 border-[#14a39a] bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <b className="text-[14.5px] text-[#0b1f3a]">{d.id ? t("editItem") : d.kind === "complaint" ? t("newComplaint") : t("newPunch")}</b>
            <button type="button" aria-label={t("close")} onClick={() => setD(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:rotate-90 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M6 6l12 12M18 6 6 18" /></button>
          </div>
          <div className="mt-3"><Circles values={PUNCH_KINDS} value={d.kind} onChange={(v) => set({ kind: v })} color={(v) => (v === "complaint" ? "#ea580c" : "#0f766e")} label={(v) => t(`kind.${v}`)} /></div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("itemTitle")}</span>
              <input className={fld} value={d.title} placeholder={d.kind === "complaint" ? t("complaintPh") : t("punchPh")} onChange={(e) => set({ title: e.target.value })} /></label>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("stage")}</span>
              <SelectMenu value={d.stage_id} onChange={(v) => set({ stage_id: v })} ariaLabel={t("stage")} placeholder={t("noStage")}
                options={[{ value: "", label: t("noStage") }, ...ctx.stages.map((s, i) => ({ value: s.id, label: `${i + 1} · ${s.name}` }))]} /></div>
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("responsible")}</span>
              <input className={fld} value={d.responsible} placeholder={t("responsiblePh")} onChange={(e) => set({ responsible: e.target.value })} /></label>
          </div>
          <label className="mt-3 block"><span className={`${lbl} mb-1 block`}>{t("detail")}</span>
            <AutoTextarea minRows={2} className={`${fld} h-auto py-2`} value={d.detail} onChange={(v) => set({ detail: v })} ariaLabel={t("detail")} /></label>
          <div className="mt-3"><span className={`${lbl} mb-2 block`}>{t("status")}</span>
            <Circles values={PUNCH_STATUS} value={d.status} onChange={(v) => set({ status: v })} color={(v) => PUNCH_COLOR[v]} label={(v) => t(`ps.${v}`)} /></div>
          <div className="mt-3"><span className={`${lbl} mb-2 block`}>{t("photos")}</span>
            {d.id ? <SitePhotoStrip key={d.id} ctx={ctx} filter={{ col: "punch_id", id: d.id }} defaults={{ punchId: d.id, stageId: d.stage_id || null }} onToast={onToast} />
              : <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{t("saveForPhotos")}</p>}</div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {d.id && <button type="button" onClick={remove} className="mr-auto text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delete")}</button>}
            <button type="button" className={btn} onClick={() => setD(null)}>{t("close")}</button>
            <button type="button" className={btnPri} disabled={busy} onClick={save}>{busy ? t("saving") : t("save")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

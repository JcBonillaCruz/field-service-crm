"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { createClient } from "@/lib/supabase/client";
import { askConfirm, confirmDelete } from "@/lib/confirm";
import {
  StageTemplate, TEMPLATE_KINDS, TemplateKind, TemplatePayment, TemplateStage, WHO, WHO_STYLE, Who,
  daysTotal, evenSplit, newId, payTotal, starterTemplates, weightTotal,
} from "@/lib/construction";
import SelectMenu from "@/components/ui/SelectMenu";
import { Check, panelClass, optionClass } from "@/components/ui/SearchSelect";
import { Toast } from "@/components/sales/SalesBits";
import { ConstructionArt } from "@/components/AppIcons";
import AutoTextarea from "@/components/ui/AutoTextarea";
import Link from "next/link";

// =====================================================================
// Paso C.1 · Construcción → Plantillas de etapas (pantalla 4 del diseño aprobado 7 dic 2026)
// Izquierda: plantillas por tipo (remodelación, pintura, gabinetes…). Derecha: la plantilla abierta:
//   nombre · tipo · días normales · etapas (arrastrables) con incluye / no incluye / quién / días / % avance (suma 100)
//   · calendario de pagos (cada pago: % y cuándo se libera; suma 100).
// El botón Guardar aparece en cuanto cambias algo (sin bajar hasta el final).
// =====================================================================

type Draft = { id: string | null; name: string; kind: TemplateKind; normal_days: number; stages: TemplateStage[]; payments: TemplatePayment[] };

export const fld = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[14px] text-[#0b1f3a] outline-none transition-colors focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";
export const card = "rounded-2xl border border-[#e3e9ec] bg-white";
export const lbl = "text-[11.5px] font-semibold text-[#5b6b80]";
export const btn = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#d5dee3] bg-white px-3.5 py-2 text-[13px] font-bold text-[#0b1f3a] transition-colors duration-100 hover:border-[#14a39a] hover:bg-[#e9f7f4] hover:text-[#0f766e] disabled:opacity-50";
export const btnPri = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#0f766e] bg-[#0f766e] px-3.5 py-2 text-[13px] font-bold text-white transition-colors duration-100 hover:bg-[#e9f7f4] hover:text-[#0f766e] disabled:opacity-50";

const toDraft = (t: StageTemplate): Draft => ({ id: t.id, name: t.name, kind: t.kind, normal_days: t.normal_days, stages: t.stages.map((s) => ({ ...s })), payments: t.payments.map((p) => ({ ...p })) });
const blankStage = (): TemplateStage => ({ id: newId(), name: "", includes: "", excludes: "", who: "us", days: 1, weight: 0 });
const sameDraft = (a: Draft | null, b: Draft | null) => JSON.stringify(a) === JSON.stringify(b);

export function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const PLUS = "M12 5v14M5 12h14";

// Quién la hace: ícono + texto de color en peso 700 (no parece botón)
export function WhoLabel({ who, label }: { who: Who; label: string }) {
  const s = WHO_STYLE[who];
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[12.5px] font-bold" style={{ color: s.color }}>
      <Icon d={s.icon} className="h-4 w-4 shrink-0" /><span className="truncate">{label}</span>
    </span>
  );
}

export function WhoPicker({ value, onChange, label }: { value: Who; onChange: (v: Who) => void; label: (w: Who) => string }) {
  return (
    <Listbox value={value} onChange={onChange}>
      <ListboxButton className="flex h-10 w-full items-center justify-between gap-1 rounded-lg border border-transparent px-2 text-left transition-colors hover:border-slate-200 hover:bg-slate-50 focus:outline-none data-[open]:border-[#0f766e] data-[open]:bg-white">
        <WhoLabel who={value} label={label(value)} />
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400" fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
      </ListboxButton>
      <ListboxOptions anchor="bottom start" transition className={`${panelClass} w-[max(var(--button-width),13rem)] focus:outline-none`}>
        {WHO.map((w) => (
          <ListboxOption key={w} value={w} className={optionClass}>
            <WhoLabel who={w} label={label(w)} />
            <Check />
          </ListboxOption>
        ))}
      </ListboxOptions>
    </Listbox>
  );
}

// Botón grande para agregar (etapa / pago): círculo con "+" que gira y se llena al pasar el mouse
function AddButton({ label, onClick, tall = false }: { label: string; onClick: () => void; tall?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={`group flex w-full items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-[#cfe3de] bg-[#fbfdfc] text-[13.5px] font-bold text-[#0f766e] transition-colors duration-150 hover:border-[#14a39a] hover:bg-[#e9f7f4] ${tall ? "min-h-[8.5rem] flex-col" : "mt-3 py-3"}`}>
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e9f7f4] text-[#0f766e] ring-1 ring-[#b9e3da] transition-all duration-200 group-hover:rotate-90 group-hover:scale-110 group-hover:bg-[#0f766e] group-hover:text-white group-hover:ring-[#0f766e]">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg>
      </span>
      {label}
    </button>
  );
}

// Número que se escribe a mano (no solo flechitas)
export function NumInput({ value, onChange, suffix, ariaLabel, max, small = false }: { value: number; onChange: (n: number) => void; suffix?: string; ariaLabel: string; max?: number; small?: boolean }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { if (Number(txt) !== value) setTxt(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative">
      <input inputMode="decimal" aria-label={ariaLabel} value={txt}
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9.]/g, "");
          setTxt(v);
          const n = Number(v);
          if (v !== "" && Number.isFinite(n)) onChange(max != null ? Math.min(max, n) : n);
          else if (v === "") onChange(0);
        }}
        onBlur={() => setTxt(String(value))}
        className={`${fld} text-right ${small ? "!h-9 !text-[13px]" : ""} ${suffix ? (suffix.length > 1 ? "pr-14" : "pr-7") : ""}`} />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[12.5px] text-slate-400">{suffix}</span>}
    </div>
  );
}

function SumPill({ total, ok, okText, badText }: { total: number; ok: boolean; okText: string; badText: string }) {
  return ok
    ? <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2.5 py-1 text-[11.5px] font-bold text-[#047857]"><Icon d="M5 12.5 10 17 19 7.5" className="h-3.5 w-3.5" />{okText}</span>
    : <span className="inline-flex items-center gap-1 rounded-full bg-[#fff1f2] px-2.5 py-1 text-[11.5px] font-bold text-[#be123c]">{badText.replace("{n}", String(total))}</span>;
}

export default function TemplatesWorkspace({ companyId, templates, needsSql, openNew, openId, back = null }: {
  companyId: string; templates: StageTemplate[]; needsSql: boolean; openNew: boolean; openId: string | null;
  back?: string | null; // C.4b: de dónde vino (ej. la cotización): al guardar te regresa ahí
}) {
  const t = useTranslations("construction");
  const locale = useLocale();
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [selId, setSelId] = useState<string | null>(openId ?? templates[0]?.id ?? null);
  const [mobileEdit, setMobileEdit] = useState(Boolean(openId));
  const [draft, setDraft] = useState<Draft | null>(() => {
    const t0 = templates.find((x) => x.id === (openId ?? templates[0]?.id));
    return t0 ? toDraft(t0) : null;
  });
  const saved = useMemo(() => { const x = templates.find((y) => y.id === selId); return x ? toDraft(x) : null; }, [templates, selId]);
  const dirty = Boolean(draft) && (draft!.id === null || !sameDraft(draft, saved));
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 2800); return () => clearTimeout(tm); } }, [toast]);

  const whoLabel = (w: Who) => t(`who.${w}`);
  const kindLabel = (k: TemplateKind) => t(`kind.${k}`);

  // Al recargar después de guardar, la plantilla abierta se queda con lo guardado
  useEffect(() => {
    if (draft?.id && !templates.some((x) => x.id === draft.id)) { const f = templates[0]; setSelId(f?.id ?? null); setDraft(f ? toDraft(f) : null); }
  }, [templates]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si no hay ninguna abierta (ej. recién cargadas las de inicio), se abre la primera completa
  useEffect(() => { if (!draft && templates.length) { setSelId(templates[0].id); setDraft(toDraft(templates[0])); } }, [templates, draft]);

  async function leaveOk() {
    if (!dirty) return true;
    return askConfirm({ title: t("discardQ"), message: t("discardText"), confirmLabel: t("discard"), tone: "danger" });
  }

  async function open(x: StageTemplate) {
    if (x.id === selId && draft?.id === x.id) { setMobileEdit(true); return; }
    if (!(await leaveOk())) return;
    setSelId(x.id); setDraft(toDraft(x)); setMobileEdit(true);
  }

  async function startNew(from?: Draft) {
    if (!(await leaveOk())) return;
    setSelId(null);
    setDraft(from ?? { id: null, name: "", kind: "remodeling", normal_days: 0, stages: [blankStage()], payments: [{ id: newId(), percent: 100, trigger: "sign", stage_id: null }] });
    setMobileEdit(true);
  }
  useEffect(() => { if (openNew && !needsSql) { startNew(); router.replace("/dashboard/construction/templates"); } }, [openNew]); // eslint-disable-line react-hooks/exhaustive-deps

  function duplicate() {
    if (!draft) return;
    // Copia con ids nuevos (los pagos siguen apuntando a la etapa correcta)
    const map = new Map<string, string>();
    const stages = draft.stages.map((s) => { const id = newId(); map.set(s.id, id); return { ...s, id }; });
    const payments = draft.payments.map((p) => ({ ...p, id: newId(), stage_id: p.stage_id ? map.get(p.stage_id) ?? null : null }));
    startNew({ ...draft, id: null, name: t("copyOf", { name: draft.name }), stages, payments });
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setStage = (id: string, patch: Partial<TemplateStage>) => setDraft((d) => (d ? { ...d, stages: d.stages.map((s) => (s.id === id ? { ...s, ...patch } : s)) } : d));
  const setPay = (id: string, patch: Partial<TemplatePayment>) => setDraft((d) => (d ? { ...d, payments: d.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)) } : d));
  const removeStage = (id: string) => setDraft((d) => (d ? {
    ...d, stages: d.stages.filter((s) => s.id !== id),
    payments: d.payments.map((p) => (p.stage_id === id ? { ...p, trigger: "sign" as const, stage_id: null } : p)),
  } : d));
  const moveStage = (from: number, to: number) => setDraft((d) => {
    if (!d || to < 0 || to >= d.stages.length || from === to) return d;
    const arr = [...d.stages]; const [x] = arr.splice(from, 1); arr.splice(to, 0, x);
    return { ...d, stages: arr };
  });

  // Arrastrar para cambiar el orden (computadora); en celular, flechitas
  const dragFrom = useRef<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const wSum = draft ? weightTotal(draft.stages) : 0;
  const pSum = draft ? payTotal(draft.payments) : 0;
  const wOk = !draft || draft.stages.length === 0 || Math.abs(wSum - 100) < 0.01;
  const pOk = !draft || draft.payments.length === 0 || Math.abs(pSum - 100) < 0.01;

  async function save() {
    if (!draft || busy) return;
    if (!draft.name.trim()) { setToast(t("err.name")); return; }
    if (draft.stages.some((s) => !s.name.trim())) { setToast(t("err.stageName")); return; }
    if (!wOk) { setToast(t("err.weights")); return; }
    if (!pOk) { setToast(t("err.payments")); return; }
    setBusy(true);
    const sb = createClient();
    const row = {
      company_id: companyId, name: draft.name.trim(), kind: draft.kind, normal_days: Math.max(0, Math.round(draft.normal_days)),
      stages: draft.stages.map((s) => ({ ...s, name: s.name.trim(), includes: s.includes.trim(), excludes: s.excludes.trim(), days: Math.max(0, Math.round(s.days)) })),
      payments: draft.payments,
    };
    let id = draft.id;
    if (id) {
      const { error } = await sb.from("construction_templates").update(row).eq("id", id);
      if (error) { setBusy(false); setToast(t("err.save")); return; }
    } else {
      const pos = templates.reduce((m, x) => Math.max(m, x.position), -1) + 1;
      const { data, error } = await sb.from("construction_templates").insert({ ...row, position: pos }).select("id").single();
      if (error || !data) { setBusy(false); setToast(t("err.save")); return; }
      id = data.id as string;
    }
    setSelId(id); setDraft({ ...draft, id, name: row.name, stages: row.stages });
    setBusy(false); setToast(t("saved"));
    // C.4b: si llegaste desde otra pantalla (ej. la cotización), regresas a donde estabas
    if (back) { router.push(back); router.refresh(); return; }
    router.refresh();
  }

  async function remove() {
    if (!draft?.id) { const f = templates[0]; setSelId(f?.id ?? null); setDraft(f ? toDraft(f) : null); setMobileEdit(false); return; }
    if (!(await confirmDelete({ title: t("deleteQ", { name: draft.name }), download: { filename: draft.name, data: draft } }))) return;
    setBusy(true);
    const { error } = await createClient().from("construction_templates").delete().eq("id", draft.id);
    setBusy(false);
    if (error) { setToast(t("err.save")); return; }
    setToast(t("deleted")); setMobileEdit(false);
    router.refresh();
  }

  async function loadStarters() {
    setBusy(true);
    const have = new Set(templates.map((x) => x.name.trim().toLowerCase()));
    const base = templates.reduce((m, x) => Math.max(m, x.position), -1) + 1;
    const rows = starterTemplates(locale).filter((r) => !have.has(r.name.toLowerCase())).map((r, i) => ({ ...r, position: base + i, company_id: companyId }));
    if (!rows.length) { setBusy(false); setToast(t("startersNone")); return; }
    const { error } = await createClient().from("construction_templates").insert(rows);
    setBusy(false);
    if (error) { setToast(t("err.save")); return; }
    setToast(t("startersAdded"));
    router.refresh();
  }

  if (needsSql) return <section className="px-5 py-10 text-center text-[14px] text-slate-500">{t("needsSql")}</section>;

  // Plantillas agrupadas por tipo (solo los tipos que tienen plantillas)
  const groups = TEMPLATE_KINDS.map((k) => ({ k, items: templates.filter((x) => x.kind === k) })).filter((g) => g.items.length);
  const stageOpts = draft ? draft.stages.map((s, i) => ({ value: s.id, label: t("payAfter", { n: i + 1, name: s.name || t("stageN", { n: i + 1 }) }) })) : [];

  return (
    <section className="px-4 pb-28 pt-5 sm:px-6 lg:px-7">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {back && <Link prefetch={false} href={back} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">← {t("backTo")}</Link>}
          <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("subtitle")}</p>
        </div>
        {templates.length > 0 && (
          <div className="flex gap-2">
            {draft?.id && <button type="button" className={btn} onClick={duplicate}><Icon d="M8 8h11v11H8zM5 16V5h11" />{t("duplicate")}</button>}
            <button type="button" className={btnPri} onClick={() => startNew()}><Icon d={PLUS} />{t("new")}</button>
          </div>
        )}
      </div>

      {/* Sin plantillas todavía */}
      {templates.length === 0 && !draft && (
        <div className={`${card} mt-5 flex flex-col items-center px-6 py-12 text-center`}>
          <ConstructionArt size={72} />
          <h2 className="mt-3 text-[16px] font-bold text-[#0b1f3a]">{t("emptyTitle")}</h2>
          <p className="mt-1 max-w-md text-[13.5px] text-[#5b6b80]">{t("emptyText")}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className={btnPri} disabled={busy} onClick={loadStarters}><Icon d="M5 12.5 10 17 19 7.5" />{t("useStarters")}</button>
            <button type="button" className={btn} onClick={() => startNew()}><Icon d={PLUS} />{t("fromScratch")}</button>
          </div>
        </div>
      )}

      {(templates.length > 0 || draft) && (
        <div className="mt-5 grid items-start gap-4 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
          {/* Lista por tipo */}
          <aside className={`${card} p-2.5 ${mobileEdit ? "hidden lg:block" : ""}`}>
            {groups.map((g, gi) => (
              <div key={g.k}>
                <p className={`flex items-center gap-2 px-3 pb-1.5 text-[11.5px] font-extrabold uppercase tracking-wide text-[#0b1f3a] ${gi ? "mt-2 border-t border-[#eef2f4] pt-3" : "pt-1.5"}`}>
                  <span className="h-2 w-2 rounded-full bg-[#14a39a]" />{kindLabel(g.k)}<span className="font-semibold text-[#94a3b8]">· {g.items.length}</span>
                </p>
                {g.items.map((x) => {
                  const on = x.id === selId && draft?.id === x.id;
                  return (
                    <button key={x.id} type="button" onClick={() => open(x)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-[13.5px] transition-colors duration-100 ${on ? "border-[#b9e3da] bg-[#e9f7f4] font-bold text-[#0b1f3a]" : "border-transparent text-[#0b1f3a] hover:bg-[#e9f7f4]"}`}>
                      <span className="min-w-0 truncate">{x.name}</span>
                      <span className={`${lbl} shrink-0`}>{t("stagesCount", { n: x.stages.length })}</span>
                    </button>
                  );
                })}
              </div>
            ))}
            {starterTemplates(locale).some((r) => !templates.some((x) => x.name.trim().toLowerCase() === r.name.toLowerCase())) && (
              <button type="button" disabled={busy} onClick={loadStarters} className="mt-2 flex w-full items-center gap-2 rounded-xl border-t border-[#eef2f4] px-3 pb-1 pt-3 text-left text-[12.5px] font-bold text-[#0f766e] hover:underline">
                <Icon d={PLUS} className="h-3.5 w-3.5" />{t("addStarters")}
              </button>
            )}
            {draft && !draft.id && (
              <div className="mt-2 rounded-xl border border-dashed border-[#b9e3da] bg-[#f3fbf8] px-3 py-2.5 text-[13.5px] font-bold text-[#0f766e]">{draft.name || t("newTemplate")}</div>
            )}
          </aside>

          {/* Plantilla abierta */}
          {draft && (
            <div className={`flex min-w-0 flex-col gap-3.5 ${mobileEdit ? "" : "hidden lg:flex"}`}>
              <button type="button" onClick={() => setMobileEdit(false)} className="flex items-center gap-1 self-start text-[13px] font-bold text-[#0f766e] lg:hidden">
                <Icon d="M15 5 8 12l7 7" />{t("allTemplates")}
              </button>

              {/* Nombre · tipo · días */}
              <div className={`${card} grid gap-3 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] sm:px-5`}>
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("name")}</span>
                  <input className={fld} value={draft.name} placeholder={t("namePh")} onChange={(e) => set({ name: e.target.value })} /></label>
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("type")}</span>
                  <SelectMenu value={draft.kind} onChange={(v) => set({ kind: v as TemplateKind })} ariaLabel={t("type")}
                    options={TEMPLATE_KINDS.map((k) => ({ value: k, label: kindLabel(k) }))} /></div>
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("normalDays")}</span>
                  <NumInput value={draft.normal_days} onChange={(n) => set({ normal_days: Math.round(n) })} suffix={t("daysShort")} ariaLabel={t("normalDays")} />
                  {daysTotal(draft.stages) > 0 && daysTotal(draft.stages) !== draft.normal_days && (
                    <button type="button" onClick={() => set({ normal_days: daysTotal(draft.stages) })} className="mt-1 text-[11.5px] font-semibold text-[#0f766e] hover:underline">
                      {t("useStageDays", { n: daysTotal(draft.stages) })}
                    </button>
                  )}
                </div>
              </div>

              {/* Etapas */}
              <div className={`${card} p-4 sm:px-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("stages")} <span className="hidden font-medium text-[#5b6b80] lg:inline">· {t("dragHint")}</span></h2>
                  <div className="flex items-center gap-3">
                    {draft.stages.length > 1 && (
                      <button type="button" onClick={() => { const w = evenSplit(draft.stages.length); set({ stages: draft.stages.map((s, i) => ({ ...s, weight: w[i] })) }); }}
                        className="text-[12.5px] font-bold text-[#5b6b80] hover:text-[#0f766e]">{t("evenSplit")}</button>
                    )}
                  </div>
                </div>

                {/* Títulos de columnas (computadora) */}
                <div className={`${lbl} mt-3 hidden grid-cols-[1.25rem_1.9rem_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_10.5rem_4.75rem_5rem_2rem] gap-2.5 pb-1.5 uppercase lg:grid`}>
                  <span /><span>#</span><span>{t("col.stage")}</span><span>{t("col.includes")}</span><span>{t("col.excludes")}</span><span>{t("col.who")}</span><span>{t("col.days")}</span><span>{t("col.weight")}</span><span />
                </div>

                <ul>
                  {draft.stages.map((s, i) => (
                    <li key={s.id}
                      onDragOver={(e) => { if (dragFrom.current === null) return; e.preventDefault(); if (dragFrom.current !== i) { moveStage(dragFrom.current, i); dragFrom.current = i; setDragging(i); } }}
                      onDrop={(e) => { e.preventDefault(); dragFrom.current = null; setDragging(null); }}
                      className={`grid grid-cols-[1.9rem_minmax(0,1fr)_auto] gap-x-2.5 gap-y-2 border-t border-[#eef2f4] py-3 transition-colors lg:grid-cols-[1.25rem_1.9rem_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_10.5rem_4.75rem_5rem_2rem] lg:items-start lg:py-2 ${dragging === i ? "bg-[#f3fbf8]" : ""}`}>
                      <span draggable onDragStart={(e) => { dragFrom.current = i; setDragging(i); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { dragFrom.current = null; setDragging(null); }}
                        className="hidden cursor-grab select-none text-center text-[15px] leading-none tracking-[-0.15em] text-slate-300 hover:text-slate-500 active:cursor-grabbing lg:mt-3 lg:block" title={t("dragHint")}>⋮⋮</span>
                      <span className="flex h-[1.65rem] w-[1.65rem] items-center justify-center rounded-lg bg-[#e9f7f4] text-[12.5px] font-extrabold text-[#0f766e] lg:mt-[7px]">{i + 1}</span>
                      <input className={`${fld} font-bold`} value={s.name} placeholder={t("stageN", { n: i + 1 })} aria-label={t("col.stage")} onChange={(e) => setStage(s.id, { name: e.target.value })} />
                      {/* Celular: flechitas para mover y quitar */}
                      <span className="flex items-center gap-0.5 lg:hidden">
                        <button type="button" aria-label={t("moveUp")} disabled={i === 0} onClick={() => moveStage(i, i - 1)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><Icon d="M6 15l6-6 6 6" /></button>
                        <button type="button" aria-label={t("moveDown")} disabled={i === draft.stages.length - 1} onClick={() => moveStage(i, i + 1)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><Icon d="M6 9l6 6 6-6" /></button>
                      </span>
                      <label className="col-span-3 col-start-1 lg:col-span-1 lg:col-start-auto"><span className={`${lbl} mb-1 block lg:hidden`}>{t("col.includes")}</span>
                        <AutoTextarea value={s.includes} placeholder={t("includesPh")} ariaLabel={t("col.includes")} onChange={(v) => setStage(s.id, { includes: v })} /></label>
                      <label className="col-span-3 col-start-1 lg:col-span-1 lg:col-start-auto"><span className={`${lbl} mb-1 block lg:hidden`}>{t("col.excludes")}</span>
                        <AutoTextarea className="text-[#5b6b80]" value={s.excludes} placeholder="—" ariaLabel={t("col.excludes")} onChange={(v) => setStage(s.id, { excludes: v })} /></label>
                      <div className="col-span-3 col-start-1 grid grid-cols-[minmax(0,1fr)_4.75rem_5rem] items-end gap-2.5 lg:contents">
                        <div className="min-w-0"><span className={`${lbl} mb-1 block lg:hidden`}>{t("col.who")}</span>
                          <WhoPicker value={s.who} onChange={(w) => setStage(s.id, { who: w })} label={whoLabel} /></div>
                        <div><span className={`${lbl} mb-1 block lg:hidden`}>{t("col.days")}</span>
                          <NumInput value={s.days} onChange={(n) => setStage(s.id, { days: Math.round(n) })} ariaLabel={t("col.days")} /></div>
                        <div><span className={`${lbl} mb-1 block lg:hidden`}>{t("col.weight")}</span>
                          <NumInput value={s.weight} onChange={(n) => setStage(s.id, { weight: n })} suffix="%" max={100} ariaLabel={t("col.weight")} /></div>
                      </div>
                      <button type="button" aria-label={t("removeStage")} onClick={() => removeStage(s.id)}
                        className="col-start-3 row-start-1 hidden h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c] lg:col-start-auto lg:row-start-auto lg:mt-1 lg:flex">
                        <Icon d="M6 6l12 12M18 6 6 18" />
                      </button>
                      <button type="button" onClick={() => removeStage(s.id)} className="col-span-3 justify-self-end text-[12px] font-semibold text-slate-400 hover:text-[#be123c] lg:hidden">{t("removeStage")}</button>
                    </li>
                  ))}
                </ul>
                {draft.stages.length === 0 && <p className="border-t border-[#eef2f4] py-6 text-center text-[13px] text-[#5b6b80]">{t("noStages")}</p>}
                <AddButton label={t("addStage")} onClick={() => set({ stages: [...draft.stages, blankStage()] })} />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2f4] pt-3">
                  <p className="text-[12px] text-[#5b6b80]">{t("weightHelp")}</p>
                  {draft.stages.length > 0 && <SumPill total={wSum} ok={wOk} okText={t("weightOk")} badText={t("weightBad")} />}
                </div>
              </div>

              {/* Calendario de pagos */}
              <div className={`${card} p-4 sm:px-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("payments")}</h2>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {draft.payments.map((p, i) => (
                    <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-[#e3e9ec] p-3">
                      <div className="flex items-center justify-between">
                        <span className={`${lbl} uppercase`}>{t("payN", { n: i + 1 })}</span>
                        {draft.payments.length > 1 && (
                          <button type="button" aria-label={t("removePayment")} onClick={() => set({ payments: draft.payments.filter((x) => x.id !== p.id) })}
                            className="rounded-md p-1 text-slate-300 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M6 6l12 12M18 6 6 18" className="h-3.5 w-3.5" /></button>
                        )}
                      </div>
                      <NumInput value={p.percent} onChange={(n) => setPay(p.id, { percent: n })} suffix="%" max={100} ariaLabel={t("payN", { n: i + 1 })} />
                      <SelectMenu value={p.trigger === "sign" ? "sign" : p.stage_id ?? "sign"} ariaLabel={t("whenReleased")}
                        onChange={(v) => setPay(p.id, v === "sign" ? { trigger: "sign", stage_id: null } : { trigger: "stage", stage_id: v })}
                        options={[{ value: "sign", label: t("paySign") }, ...stageOpts]} />
                    </div>
                  ))}
                  <AddButton tall label={t("addPayment")} onClick={() => set({ payments: [...draft.payments, { id: newId(), percent: Math.max(0, Math.round((100 - pSum) * 100) / 100), trigger: draft.stages.length ? "stage" : "sign", stage_id: draft.stages.length ? draft.stages[draft.stages.length - 1].id : null }] })} />
                </div>
                {draft.payments.length === 0 && <p className="py-4 text-center text-[13px] text-[#5b6b80]">{t("noPayments")}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2f4] pt-3">
                  <p className="text-[12px] text-[#5b6b80]">{t("payHelp")}</p>
                  {draft.payments.length > 0 && <SumPill total={pSum} ok={pOk} okText={t("payOk")} badText={t("payBad")} />}
                </div>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={remove} disabled={busy} className="text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">
                  {draft.id ? t("deleteTemplate") : t("cancelNew")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Guardar: aparece en cuanto cambias algo */}
      {draft && dirty && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#dfe7ee] bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,40,60,0.06)] backdrop-blur lg:left-64">
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto hidden text-[13px] text-[#5b6b80] sm:block">{t("unsaved")}</span>
            <button type="button" className={btn} disabled={busy} onClick={() => { if (draft.id) setDraft(saved); else remove(); }}>{t("discard")}</button>
            <button type="button" className={btnPri} disabled={busy} onClick={save}>{busy ? t("saving") : back ? t("saveBack") : t("save")}</button>
          </div>
        </div>
      )}
      <Toast text={toast} />
    </section>
  );
}

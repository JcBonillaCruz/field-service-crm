"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useFmt, useJobError } from "@/i18n/useFmt";
import { askConfirm } from "@/lib/confirm";
import { useCompanyModule } from "@/components/module-ctx";
import { PERMIT_COLS, Permit, PermitKind, TONES, hasPermits, isOpen, signPermitFile, sortPermits, toneOf } from "@/lib/permits";
import { PermitArt, PermitPill, usePermitText } from "@/components/permits/PermitBits";
import { PermitDialog, PermitNext, ghostBtn } from "@/components/permits/PermitFlow";

// =====================================================================
// Paso M.0b · Permisos dentro de un trabajo (oficina y técnico) o de un proyecto de construcción.
//  El borde de cada permiso dice cómo va: verde pasó, rojo no pasó, anaranjado falta algo.
// =====================================================================
const DEFAULT_KIND: Record<string, PermitKind> = { hvac: "mechanical", plumbing: "plumbing", electrical: "electrical" };
const STEPS = ["requested", "approved", "inspection", "passed"] as const;

export default function PermitCard({ companyId, jobId = null, projectId = null, variant = "office", seeMoney = false, readOnly = false, stageName, onToast, onChanged, onAddLine, onOpen }: {
  companyId: string; jobId?: string | null; projectId?: string | null; variant?: "office" | "tech"; seeMoney?: boolean; readOnly?: boolean;
  stageName?: (id: string | null) => string; onToast?: (m: string, err?: boolean) => void; onChanged?: () => void;
  onAddLine?: (name: string, amount: number) => Promise<boolean>; onOpen?: (n: Permit[]) => void;
}) {
  const x = usePermitText(), t = x.t;
  const tc = useTranslations("common");
  const f = useFmt();
  const jobErr = useJobError();
  const mod = useCompanyModule();
  const [list, setList] = useState<Permit[] | null>(null);
  const [edit, setEdit] = useState<Permit | null>(null);
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<string | null>(null);
  const tech = variant === "tech";
  const load = useCallback(async () => {
    const { data, error } = await createClient().from("city_permits").select(PERMIT_COLS).eq(jobId ? "job_id" : "project_id", (jobId ?? projectId) as string).order("created_at");
    if (error) { setList(null); return; }
    setList(sortPermits((data ?? []) as Permit[]));
  }, [jobId, projectId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { onOpen?.((list ?? []).filter(isOpen)); }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sb = createClient(), id = jobId ?? projectId;
    const ch = sb.channel(`permits-${id}`).on("postgres_changes", { event: "*", schema: "public", table: "city_permits", filter: `${jobId ? "job_id" : "project_id"}=eq.${id}` }, () => load()).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [jobId, projectId, load]);
  // Desde la lista o Para hoy se llega con #permits
  const ready = list !== null;
  useEffect(() => { if (ready && window.location.hash === "#permits") document.getElementById("permits")?.scrollIntoView({ block: "start" }); }, [ready]);

  const done = () => { load(); onChanged?.(); };
  if (!list || (!hasPermits(mod) && !list.length) || (tech && !list.some((p) => p.status !== "not_required"))) return null;
  const shown = list.filter((p) => p.status !== "not_required");

  async function add() {
    setBusy(true);
    const { data, error } = await createClient().from("city_permits").insert({ company_id: companyId, job_id: jobId, project_id: projectId, kind: DEFAULT_KIND[mod] ?? "building", status: "needed" }).select(PERMIT_COLS).single();
    setBusy(false);
    if (error || !data) return onToast?.(jobErr(error), true);
    done(); setEdit(data as Permit);
  }
  async function remove(p: Permit) {
    if (!(await askConfirm({ title: t("delQ"), message: t("delMsg"), confirmLabel: tc("delete"), tone: "danger" }))) return;
    const { error } = await createClient().from("city_permits").delete().eq("id", p.id);
    if (error) return onToast?.(jobErr(error), true);
    done();
  }
  async function open(p: Permit, path: string) {
    const w = window.open("", "_blank"); // se abre ya, para que el teléfono no lo bloquee
    const url = await signPermitFile(p, path);
    if (url && w) { w.opener = null; w.location.href = url; } else { w?.close(); onToast?.(t("eOpen"), true); }
  }

  return (
    <section id="permits" className={`scroll-mt-20 rounded-2xl border border-slate-200 bg-white ${tech ? "mt-3 px-4 py-3.5" : "p-5"}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={`${tech ? "text-[15px]" : "text-[16px]"} font-semibold text-[#0b1f3a]`}>{t("cardTitle")}</h2>
        {!tech && !readOnly && <button type="button" disabled={busy} onClick={add} className="rounded-lg px-2 py-1.5 text-[13.5px] font-semibold text-[#0b1f3a] hover:bg-slate-100 disabled:opacity-60">+ {t("add")}</button>}
      </div>
      {!shown.length && <p className="mt-1 text-[14px] text-slate-600">{list.length ? t("noneNeeded") : t("empty")}</p>}
      <div className="mt-3 space-y-3 empty:hidden">
        {shown.map((p) => {
          const tone = toneOf(p), c = TONES[tone];
          const at = p.status === "passed" ? 4 : p.status === "failed" || p.status === "scheduled" ? 2 : p.status === "approved" ? 2 : p.status === "requested" ? 1 : 0;
          const dates = [p.requested_on, p.approved_on, p.inspect_on, p.status === "passed" ? p.result_at?.slice(0, 10) ?? null : null];
          return (
            <article key={p.id} className="rounded-xl border-2 p-4" style={{ borderColor: c.line }}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <PermitArt size={42} tone={tone} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-[15.5px] font-bold text-[#0b1f3a]">{x.kind(p.kind)}{p.number ? ` · ${p.number}` : ""}</p>
                  <p className="text-[13px] text-slate-600">{[p.city, stageName?.(p.stage_id)].filter(Boolean).join(" · ") || t("noCity")}</p>
                </div>
                <PermitPill p={p} big />
              </div>
              <p className="mt-3 text-[14.5px] font-semibold" style={{ color: c.fg }}>{x.need(p)}</p>
              {!tech && (
                <ol className="mt-3 grid grid-cols-4">
                  {STEPS.map((s, i) => {
                    const ok = i < at, now = i === at && p.status !== "passed", bad = p.status === "failed" && i === 2;
                    return (
                      <li key={s} className="min-w-0 pr-2">
                        <span className="flex items-center gap-1.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2" style={bad ? { borderColor: "#d3183f", background: "#d3183f", color: "#fff" } : ok ? { borderColor: "#15803d", background: "#15803d", color: "#fff" } : { borderColor: now ? "#e8713a" : "#cbd5df" }}>
                          {ok || bad ? <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={bad ? "M7 7l10 10M17 7 7 17" : "m6 12.5 4 4L18 8"} /></svg> : now ? <span className="h-2 w-2 rounded-full bg-[#e8713a]" /> : null}</span>
                          {i < 3 && <span className="h-[3px] flex-1 rounded-full" style={{ background: i < at - 1 || p.status === "passed" ? "#15803d" : "#d3dbe4" }} />}</span>
                        <span className={`mt-1 block text-[12.5px] ${ok || now ? "font-semibold text-[#0b1f3a]" : "text-slate-600"}`}>{t(`step.${s}`)}</span>
                        <span className="block text-[12px] text-slate-600">{dates[i] ? x.day(dates[i]) : ""}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
              {(p.status === "passed" || p.status === "failed") && (p.result_note || p.result_by_name) && (
                <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-[13.5px] text-[#0b1f3a]">{p.result_note}{p.result_note && p.result_by_name ? "\n" : ""}{p.result_by_name && <span className="text-slate-600">{p.result_by_name}{p.result_at ? ` · ${f.dateTime(new Date(p.result_at))}` : ""}</span>}</p>
              )}
              {!readOnly && <div className="mt-3.5"><PermitNext p={p} canManage={!tech} onDone={done} onToast={onToast} /></div>}
              <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-slate-200 pt-2.5 text-[13.5px] font-semibold text-[#0b1f3a] [&>button]:h-9 [&>button]:rounded-lg [&>button]:px-2 [&>button:hover]:bg-slate-100">
                {p.file_path && <button type="button" onClick={() => open(p, p.file_path!)}>{t("seeFile")}</button>}
                {p.result_photo && <button type="button" onClick={() => open(p, p.result_photo!)}>{t("seePhoto")}</button>}
                {!tech && !readOnly && <button type="button" onClick={() => setEdit(p)}>{p.file_path ? t("edit") : t("editFile")}</button>}
                {!tech && p.history.length > 1 && <button type="button" aria-expanded={hist === p.id} onClick={() => setHist(hist === p.id ? null : p.id)}>{t("history")}</button>}
                {!tech && !readOnly && <button type="button" className="!text-slate-600 hover:!text-[#b4123c]" onClick={() => remove(p)}>{tc("delete")}</button>}
              </div>
              {hist === p.id && <ul className="mt-1.5 space-y-1 px-2 text-[13px] text-slate-600">{[...p.history].reverse().map((h, i) => <li key={i}><b className="font-semibold text-[#0b1f3a]">{t(`st.${h.status}`)}</b>{h.status === "scheduled" && h.on ? ` ${x.day(h.on)}` : ""} · {f.dateTime(new Date(h.at))}{h.by ? ` · ${h.by}` : ""}{h.note ? ` · ${h.note}` : ""}</li>)}</ul>}
              {seeMoney && !tech && <PermitMoney p={p} readOnly={readOnly} onAddLine={onAddLine} onToast={onToast} />}
            </article>
          );
        })}
      </div>
      {edit && <PermitDialog p={edit} mode="edit" onClose={() => setEdit(null)} onDone={(m) => { setEdit(null); onToast?.(m); done(); }} />}
    </section>
  );
}

// ---------- Solo dueño y gerente: lo que cobra la ciudad contra lo que se le cobra al cliente ----------
function PermitMoney({ p, readOnly, onAddLine, onToast }: { p: Permit; readOnly: boolean; onAddLine?: (name: string, amount: number) => Promise<boolean>; onToast?: (m: string, err?: boolean) => void }) {
  const { t } = usePermitText();
  const tc = useTranslations("common");
  const f = useFmt();
  const jobErr = useJobError();
  const [cost, setCost] = useState(""), [price, setPrice] = useState(""), [paid, setPaid] = useState(false);
  const [ready, setReady] = useState(false), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => {
    createClient().from("city_permit_costs").select("city_cost, client_price, expense_id").eq("permit_id", p.id).maybeSingle().then(({ data, error }) => {
      if (error) return;
      setCost(data?.city_cost != null ? String(Number(data.city_cost)) : ""); setPrice(data?.client_price != null ? String(Number(data.client_price)) : ""); setPaid(Boolean(data?.expense_id)); setReady(true);
    });
  }, [p.id]);
  if (!ready) return null;
  const c = Number(cost) || 0, v = Number(price) || 0;
  async function save() {
    setBusy(true);
    const { error } = await createClient().rpc("permit_money_save", { p_permit: p.id, p_cost: cost === "" ? null : c, p_price: price === "" ? null : v, p_paid: paid });
    setBusy(false);
    if (error) return onToast?.(jobErr(error), true);
    setDirty(false); onToast?.(t("saved"));
  }
  const box = (id: string, label: string, val: string, set: (s: string) => void) => (
    <label className="block min-w-0 flex-1 basis-36"><span className="mb-1 block text-[13px] font-semibold text-slate-700">{label}</span>
      <span className="flex h-11 items-center rounded-xl border border-slate-300 bg-white px-3 focus-within:border-[#0b1f3a]"><span className="text-slate-600">$</span>
        <input id={`${id}-${p.id}`} inputMode="decimal" disabled={readOnly} value={val} placeholder="0" onChange={(e) => { setDirty(true); set(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 10)); }} className="min-w-0 flex-1 bg-transparent pl-1.5 text-[16px] font-semibold text-[#0b1f3a] outline-none" /></span></label>
  );
  return (
    <div className="mt-3 rounded-xl border border-[#0b1f3a] p-4">
      <p className="text-[14.5px] font-bold text-[#0b1f3a]">{t("onlyYou")}</p><p className="mb-3 text-[13px] text-slate-600">{t("onlyYouSub")}</p>
      <div className="flex flex-wrap items-end gap-3">
        {box("cost", t("cityCost"), cost, setCost)}{box("price", t("clientPrice"), price, setPrice)}
        <p className="pb-1 text-right"><span className="block text-[13px] text-slate-600">{v - c < 0 ? t("lose") : t("keep")}</span><b className="text-[19px]" style={{ color: v - c < 0 ? TONES.red.fg : TONES.green.fg }}>{f.usd(Math.abs(v - c))}</b></p>
      </div>
      {!readOnly && <>
        <label className="mt-3 flex items-start gap-2.5 text-[14px] text-[#0b1f3a]"><input type="checkbox" checked={paid} disabled={!c} onChange={(e) => { setDirty(true); setPaid(e.target.checked); }} className="mt-0.5 h-5 w-5 accent-[#0b1f3a]" /><span>{t("paidCity")}<span className="block text-[12.5px] text-slate-600">{t("paidCityHint")}</span></span></label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={save} disabled={!dirty || busy} className="h-10 rounded-xl bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">{busy ? tc("saving") : tc("save")}</button>
          {onAddLine && v > 0 && <button type="button" disabled={busy || dirty} onClick={async () => { setBusy(true); const ok = await onAddLine(t("lineName"), v); setBusy(false); if (ok) onToast?.(t("lineAdded")); }} className={`${ghostBtn} !h-10 !text-[13.5px]`}>{t("addLine")}</button>}
        </div></>}
    </div>
  );
}

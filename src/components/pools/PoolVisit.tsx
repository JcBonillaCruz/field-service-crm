"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { onLive } from "@/lib/live";
import { compressPhoto } from "@/lib/photo-compress";
import { removeJobFiles, signJobFiles, uploadJobFile } from "@/lib/job-storage";
import { BP_FORMULA, DoseKey, PoolFormula, PoolWater, ReadingKey, applyDoses, balanceOf, fcMinimum, formulaDose, lsi, mergeFormulas, readingState, visitFlags, visitPlan } from "@/lib/pool-chem";
import { ChemProduct, PoolSettings, PoolVisitRow, Readings, Water, isBaseTask, isDue, numOf, poolRanges, poolSettings, tasksOf } from "@/lib/pools";
import type { MissBack, MissReason } from "@/lib/pool-routes";
import PoolMiss from "@/components/pools/PoolMiss";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { PoolArt, pBtn, pPri } from "@/components/pools/PoolBits";
import { useFormulaText } from "@/components/pools/formula-text";

// =====================================================================
// Paso M.3b · La visita de la alberca en 3 pasos: lecturas → qué echar → tareas y foto.
// Una sola pieza para el teléfono del técnico y la ficha del trabajo en la oficina. Todo llega en una llamada (pool_visit_page)
// y se guarda en otra (pool_visit_save): lecturas, químicos, inventario, tareas y foto, todo o nada.
// Lo que va escribiendo se queda en el teléfono por si se cierra la app.
// =====================================================================
type Mark = { v: number; at: string } | null;
type VPool = { id: string; name: string | null; gallons: number; water: Water; surface: string | null; gate_code: string | null; gate_note: string | null; dog: string | null; note: string | null;
  last: { at: string; readings: Readings } | null; monthly: Record<"cya" | "ch" | "salt", Mark>; tasks_last: Record<string, string>; saved: Record<string, PoolVisitRow> | null };
type Miss = { visit_id: string; reason: MissReason; note: string | null; photo: string; back: MissBack; created_at: string; by_name: string | null };
type Page = { next_day?: string; misses?: Record<string, Miss>; settings: PoolSettings; formulas: PoolFormula[]; products: ChemProduct[]; pools: VPool[] };
type Draft = { step: number; r: Partial<Record<ReadingKey, string>>; amounts: Record<string, string>; extra: string[]; tasks: Record<string, boolean>; note: string };
const EVERY: ReadingKey[] = ["fc", "ph", "ta", "tempF"], MONTHLY = ["cya", "ch", "salt"] as const;
const STEP: Record<ReadingKey, [number, number, number]> = { fc: [0.5, 1, 3], ph: [0.1, 1, 7.5], ta: [10, 0, 90], tempF: [1, 0, 80], cya: [5, 0, 40], ch: [10, 0, 250], salt: [100, 0, 3200] }; // salto, decimales, si nunca se ha medido
const LIMIT: Record<ReadingKey, [number, number]> = { fc: [0, 50], ph: [5, 10], ta: [0, 1000], tempF: [32, 120], cya: [0, 1000], ch: [0, 3000], salt: [0, 50000] };
const idOf = (f: PoolFormula) => (f.key === "custom" ? f.id! : f.key);

export default function PoolVisit({ jobId, companyId, visitId, office = false, canFill, canMiss = false, onMissed, onToast, onSaved, onState }: {
  jobId: string; companyId: string; visitId: string | null; office?: boolean; canFill: boolean; canMiss?: boolean; onMissed?: () => void; onToast: (m: string, err?: boolean) => void; onSaved?: () => void; onState?: (pending: boolean) => void;
}) {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  const [d, setD] = useState<Page | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  // Paso M.3c: "No se pudo" (también se abre directo desde Mi ruta con ?miss=1)
  const [miss, setMiss] = useState(false);
  const missOk = Boolean(canMiss && visitId && d?.pools.length && d.next_day && !d.misses?.[visitId] && !d.pools.some((p) => p.saved?.[visitId]));
  const asked = useRef(false);
  useEffect(() => {
    if (!missOk || asked.current) return;
    asked.current = true;
    const u = new URL(window.location.href);
    if (u.searchParams.get("miss") === "1") { u.searchParams.delete("miss"); window.history.replaceState(window.history.state, "", u.toString()); setMiss(true); }
  }, [missOk]);
  async function seePhoto(path: string) { const w = window.open("", "_blank"); const url = (await signJobFiles(jobId, [path]))[path]; if (w && url) { w.opener = null; w.location.href = url; } else w?.close(); }
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc("pool_visit_page", { p_job: jobId });
    if (error || !data) return setFailed(true);
    const p = data as Omit<Page, "settings"> & { settings: Partial<PoolSettings> | null };
    setFailed(false); setD({ ...p, settings: poolSettings(p.settings) });
  }, [jobId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onLive(["pool_visits"], () => load(), { job: jobId }), [load, jobId]);
  const savedOf = (p: VPool) => (visitId && p.saved?.[visitId]) || null;
  const pending = Boolean(d && visitId && d.pools.some((p) => !p.saved?.[visitId]));
  const st = useRef(onState); st.current = onState;
  useEffect(() => { st.current?.(pending); }, [pending]);
  const box = "mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5";
  if (failed) return <div className={box}><p className="text-[14px] text-slate-700">{t("vLoadFail")}</p><button type="button" onClick={load} className="mt-1 h-10 text-[14px] font-semibold text-[#0f766e]">{t("vRetry")}</button></div>;
  if (!d) return <div className="mt-3 h-28 animate-pulse rounded-2xl bg-slate-100" />;
  if (!d.pools.length) return <div className={box}><p className="text-[15px] font-semibold text-[#0b1f3a]">{t("tabPool")}</p><p className="mt-0.5 text-[14px] text-slate-600">{t(office ? "vNoPoolOffice" : "vNoPool")}</p>
    {office && <Link prefetch={false} href="/dashboard/jobs/pools/new" className="mt-1 inline-flex h-10 items-center text-[14px] font-semibold text-[#0f766e]">{t("new")}</Link>}</div>;
  const cur = d.pools.find((p) => p.id === open);
  const misses = Object.values(d.misses ?? {}).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      {misses.map((m) => <section key={m.visit_id} className={box}><p className="text-[15px] font-semibold text-[#be123c]">{t("msTitle")}: {t(`miss.${m.reason}`)}</p>
        <p className="text-[14px] text-slate-600">{[new Date(m.created_at).toLocaleString(tag, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), m.by_name, m.note].filter(Boolean).join(" · ")}</p>
        <button type="button" onClick={() => seePhoto(m.photo)} className="h-10 text-[14px] font-semibold text-[#0f766e]">{t("msSeePhoto")}</button></section>)}
      {d.pools.map((p) => {
        const s = savedOf(p);
        const kind = { cya: s?.readings.cya ?? p.monthly?.cya?.v ?? 40, kind: p.water };
        return (
          <section key={p.id} className={box}>
            <div className="flex items-center gap-3"><PoolArt size={38} />
              <div className="min-w-0 flex-1"><h2 className="truncate text-[15.5px] font-semibold text-[#0b1f3a]">{p.name || t("tabPool")}</h2><p className="text-[13px] text-slate-600">{t("rowSub", { gal: p.gallons.toLocaleString(tag), water: t(`water.${p.water}`).toLowerCase() })}</p></div>
              <span className={`shrink-0 text-[13px] font-semibold ${s ? "text-[#15803d]" : "text-[#a34a10]"}`}>{t(s ? "vDone" : "vPending")}</span></div>
            {(p.gate_code || p.gate_note || p.dog || p.note) && <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 text-[14px]">
              {(p.gate_code || p.gate_note) && <><dt className="text-slate-600">{t("photo.gate")}</dt><dd className="break-words font-semibold text-[#0b1f3a]">{[p.gate_code, p.gate_note].filter(Boolean).join(" · ")}</dd></>}
              {p.dog && <><dt className="text-slate-600">{t("dog")}</dt><dd className="break-words font-semibold text-[#0b1f3a]">{p.dog}</dd></>}
              {p.note && <><dt className="text-slate-600">{t("note")}</dt><dd className="whitespace-pre-line break-words text-[#0b1f3a]">{p.note}</dd></>}
            </dl>}
            {s && <p className="mt-3 border-t border-slate-100 pt-3 text-[14px] text-[#0b1f3a]">{(["fc", "ph", "ta"] as const).filter((k) => s.readings[k] != null).map((k, i) => <span key={k}>{i ? " · " : ""}{t(`rd.${k}`)} <b className={readingState(k, s.readings[k]!, kind, poolRanges(d.settings)) ? "text-[#be123c]" : ""}>{s.readings[k]!.toLocaleString(tag)}</b></span>)}</p>}
            {canFill && visitId ? <button type="button" onClick={() => setOpen(p.id)} className={`${s ? pBtn : pPri} mt-3 w-full`}>{t(s ? "vFix" : "vStart")}</button> : !s && !office && <p className="mt-2 text-[13px] text-slate-600">{t("vStartFirst")}</p>}
          </section>
        );
      })}
      {missOk && <button type="button" onClick={() => setMiss(true)} className={`${pBtn} mt-3 w-full`}>{t("msTitle")}</button>}
      {miss && missOk && <PoolMiss jobId={jobId} companyId={companyId} visitId={visitId!} nextDay={d.next_day!} onClose={() => setMiss(false)} onDone={(m) => { setMiss(false); onToast(m); load(); onSaved?.(); setTimeout(() => onMissed?.(), 2600); }} />}
      {cur && visitId && <Steps key={cur.id} d={d} p={cur} saved={savedOf(cur)} jobId={jobId} companyId={companyId} visitId={visitId} onClose={() => setOpen(null)}
        onDone={async (short) => { setOpen(null); onToast(short ? t("vSavedShort", { list: short }) : t("vSaved")); await load(); onSaved?.(); }} />}
    </>
  );
}

function Steps({ d, p, saved, jobId, companyId, visitId, onClose, onDone }: { d: Page; p: VPool; saved: PoolVisitRow | null; jobId: string; companyId: string; visitId: string; onClose: () => void; onDone: (short: string) => void }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const x = useFormulaText();
  const tag = intlTag(useLocale());
  const store = `bp-pool-${visitId}-${p.id}`;
  const ranges = useMemo(() => poolRanges(d.settings), [d.settings]);
  const formulas = useMemo(() => mergeFormulas(d.formulas, d.settings.formula_mode === "mine"), [d]);
  const suggest = d.settings.formula_mode !== "none";
  const tasks = useMemo(() => tasksOf(d.settings, p.water).filter((k) => !k.months || isDue(p.tasks_last[k.id], k.months) || saved?.tasks.some((s) => s.id === k.id)), [d, p, saved]);
  const [v, setV] = useState<Draft>(() => {
    const base: Draft = { step: 1, r: {}, amounts: {}, extra: [], tasks: {}, note: "" };
    if (saved) {
      const ids = saved.doses.map((q) => q.fid || q.key);
      return { ...base, r: Object.fromEntries(Object.entries(saved.readings).map(([k, n]) => [k, String(n)])), amounts: Object.fromEntries(saved.doses.map((q) => [q.fid || q.key, String(q.amount)])), extra: ids, tasks: Object.fromEntries(saved.tasks.map((k) => [k.id, k.on])), note: saved.note ?? "" };
    }
    try { const raw = localStorage.getItem(store); if (raw) return { ...base, ...(JSON.parse(raw) as Draft) }; } catch { /* sin memoria del teléfono */ }
    return base;
  });
  useEffect(() => { if (!saved) try { localStorage.setItem(store, JSON.stringify(v)); } catch { /* igual */ } }, [v, saved, store]);
  const [photo, setPhoto] = useState<{ file?: File; path?: string; url: string } | null>(saved?.photo ? { path: saved.photo, url: "" } : null);
  useEffect(() => { if (saved?.photo) signJobFiles(jobId, [saved.photo]).then((m) => setPhoto((c) => (c && c.path === saved.photo && !c.file ? { ...c, url: m[saved.photo!] ?? "" } : c))); }, [saved, jobId]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const cam = useRef<HTMLInputElement>(null), body = useRef<HTMLDivElement>(null);
  const go = (step: number) => { setErr(""); setV((o) => ({ ...o, step })); body.current?.scrollTo({ top: 0 }); };

  // Una vez al mes: CYA y calcio (y sal). Si no toca, se pueden medir de todos modos.
  const monthly = MONTHLY.filter((k) => k !== "salt" || p.water === "salt");
  const due = monthly.filter((k) => isDue(p.monthly?.[k]?.at, 1));
  const [showMonth, setShowMonth] = useState(due.length > 0 || monthly.some((k) => v.r[k]));
  const val = (k: ReadingKey) => numOf(v.r[k] ?? "");
  const known = (k: "cya" | "ch" | "salt") => val(k) ?? p.monthly?.[k]?.v ?? null;
  const w: PoolWater = { gal: p.gallons, kind: p.water, tempF: val("tempF") ?? 80, fc: val("fc") ?? 0, ph: val("ph") ?? 7.5, ta: val("ta") ?? 90, cya: known("cya") ?? 40, ch: known("ch") ?? 250, salt: p.water === "salt" ? known("salt") : null };
  const ready = val("fc") != null && val("ph") != null && val("ta") != null;
  const plan = ready && suggest && !saved ? visitPlan(w, { cya: val("cya") != null, ch: val("ch") != null, salt: val("salt") != null }, ranges, formulas) : [];
  const rows = [...plan.map((s) => ({ f: s.f, s })), ...v.extra.filter((id) => !plan.some((s) => idOf(s.f) === id)).map((id) => ({ f: formulas.find((f) => idOf(f) === id), s: null })).filter((q): q is { f: PoolFormula; s: null } => Boolean(q.f))].map(({ f, s }) => {
    const id = idOf(f), max = f.key === "acid" ? formulaDose(f, w, ranges).max : null, raw = v.amounts[id], amount = Math.min(max ?? Infinity, raw != null ? numOf(raw) ?? 0 : s?.amount ?? 0);
    return { f, s, id, max, raw, amount, prod: d.products.find((q) => q.key === id) ?? null };
  });
  const taken = rows.map((q) => ({ key: q.f.key, amount: q.amount, strength: q.f.strength }));
  const after = applyDoses(w, taken), canLsi = val("tempF") != null && known("ch") != null && known("cya") != null;
  const before = ready && canLsi ? lsi(w) : null, later = ready && canLsi ? lsi(after) : null;
  const flags = visitFlags(w, ranges, taken);
  const setR = (k: ReadingKey, s: string) => { setErr(""); setV((o) => ({ ...o, r: { ...o.r, [k]: s }, amounts: saved ? o.amounts : {} })); }; // si cambia una lectura, se vuelve a calcular
  const setAmount = (id: string, s: string) => setV((o) => ({ ...o, amounts: { ...o.amounts, [id]: s } }));
  const n = (q: number, dec = 1) => q.toLocaleString(tag, { maximumFractionDigits: dec });
  const nameOf = (f: PoolFormula) => f.product || (f.key === "custom" ? f.name ?? "" : t(`f.${f.key}.product`));
  const taskName = (k: { id: string; label: string | null }) => k.label || (isBaseTask(k.id) ? t(`task.${k.id}` as never) : "");

  function bump(k: ReadingKey, dir: 1 | -1) {
    const [st, dec, start] = STEP[k], cur = val(k), base = cur ?? (k === "cya" || k === "ch" || k === "salt" ? p.monthly?.[k]?.v : p.last?.readings[k]) ?? start;
    setR(k, Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], cur == null ? base : cur + dir * st)).toFixed(dec));
  }
  async function next() {
    setErr("");
    if (v.step === 1) {
      if (!ready) return setErr(t("eReadings"));
      const bad = [...EVERY, ...monthly].find((k) => { const q = val(k); return q != null && (q < LIMIT[k][0] || q > LIMIT[k][1]); });
      if (bad) return setErr(t("eReading", { name: t(`rd.${bad}`) }));
      return go(2);
    }
    if (v.step === 2) return go(3);
    if (!photo && d.settings.photo_required) return setErr(t("ePhotoMissing"));
    const left = tasks.filter((k) => !v.tasks[k.id]);
    if (left.length && !(await askConfirm({ title: t("tasksLeftQ"), message: left.map(taskName).join(", "), confirmLabel: t("vSaveAnyway") }))) return;
    setBusy(true);
    const sb = createClient();
    let path = photo?.path ?? null, up: string | null = null;
    const fail = async (m: string) => { if (up) await removeJobFiles(jobId, [up]); setBusy(false); setErr(m); };
    if (photo?.file) {
      try {
        const c = await compressPhoto(photo.file), r = await uploadJobFile({ companyId, jobId, body: c.blob, ext: c.ext, mime: c.mime });
        if ("error" in r) return fail(t("ePhoto", { why: r.error }));
        path = up = r.path;
      } catch (e) { return fail(t("ePhoto", { why: (e as Error).message })); }
    }
    const readings = Object.fromEntries([...EVERY, ...monthly].map((k) => [k, val(k)]).filter(([, q]) => q != null));
    const { data, error } = await sb.rpc("pool_visit_save", { p_visit: visitId, p_pool: p.id, p: {
      readings, lsi_before: before, lsi_after: later, note: v.note, photo: path, tasks: tasks.map((k) => ({ id: k.id, label: taskName(k), on: Boolean(v.tasks[k.id]) })),
      doses: rows.filter((q) => q.amount > 0).map((q) => ({ key: q.f.key, fid: q.f.key === "custom" ? q.f.id : null, name: nameOf(q.f), strength: q.f.strength, unit: q.f.unit, suggested: q.s?.amount ?? null, amount: q.amount,
        formula: { method: q.f.method, data: q.f.data, when_at: q.f.when_at, target: q.f.target, max_day: q.f.max_day, own: Boolean(q.f.id) } })),
    } });
    if (error) { const m = error.message; return fail(/POOL_INVOICED/.test(m) ? t("eInvoiced") : /ACID_MAX/.test(m) ? t("eAcidMax") : /JOB_CLOSED/.test(m) ? t("eClosed") : /BAD_READING/.test(m) ? t("eReadings") : /PHOTO_REQUIRED/.test(m) ? t("ePhotoMissing") : tc("cantSave")); }
    // La foto también queda con los archivos del trabajo, para el reporte del cliente
    if (up) await sb.rpc("job_file_add", { p_job: jobId, p_path: up, p_kind: "after", p_caption: t("photoCaption"), p_phase: null, p_file_type: "image", p_file_name: null, p_bytes: null, p_width: null, p_height: null });
    try { localStorage.removeItem(store); } catch { /* igual */ }
    // Paso M.3d: correo de resumen al cliente (una sola vez; el servidor decide si hay correo y si está prendido)
    fetch("/api/jobs/pool-visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId, poolId: p.id }) }).catch(() => {});
    onDone(((data as PoolVisitRow).doses ?? []).filter((q) => (q.short ?? 0) > 0 && q.qty).map((q) => q.name).join(", "));
  }

  const sq = "flex h-12 w-12 shrink-0 items-center justify-center border border-slate-300 bg-white text-[22px] font-medium text-[#0b1f3a] active:bg-slate-100";
  const sec = "rounded-2xl border border-slate-200 bg-white";
  const field = (k: ReadingKey) => {
    const q = val(k), s = q == null ? 0 : readingState(k, q, { cya: w.cya, kind: p.water }, ranges), old = k === "cya" || k === "ch" || k === "salt" ? p.monthly?.[k]?.v : p.last?.readings[k];
    const [lo, hi] = k === "tempF" ? [0, 0] : k === "fc" ? [x.n(fcMinimum(w.cya, p.water)), x.n(ranges.fcMax)] : [x.n(ranges[k].min), x.n(ranges[k].max)];
    const hint = [s < 0 ? t("low") : s > 0 ? t("high") : "", k === "tempF" ? "" : t("rangeN", { a: lo, b: hi }), old != null ? t("beforeN", { v: n(old) }) : ""].filter(Boolean).join(" · ");
    return (
      <div key={k} className="flex items-center gap-2 px-3.5 py-2.5">
        <label htmlFor={`rd-${k}`} className="min-w-0 flex-1"><b className="block text-[15px] font-semibold text-[#0b1f3a]">{t(`rd.${k}`)}</b><span className={`block text-[13px] ${s ? "font-semibold text-[#be123c]" : "text-slate-600"}`}>{hint}</span></label>
        <span className="flex shrink-0"><button type="button" aria-label={t("less", { name: t(`rd.${k}`) })} onClick={() => bump(k, -1)} className={`${sq} rounded-l-xl`}>−</button>
          <input id={`rd-${k}`} inputMode="decimal" autoComplete="off" value={v.r[k] ?? ""} placeholder="—" onChange={(e) => setR(k, e.target.value.replace(/[^\d.,]/g, ""))}
            className={`h-12 w-[68px] border-y border-slate-300 bg-white text-center text-[18px] font-bold outline-none focus:bg-[#f3fbf8] ${s ? "text-[#be123c]" : "text-[#0b1f3a]"}`} />
          <button type="button" aria-label={t("more", { name: t(`rd.${k}`) })} onClick={() => bump(k, 1)} className={`${sq} rounded-r-xl`}>+</button></span>
      </div>
    );
  };
  const balance = (l: number | null, title: string) => { const b = l == null ? null : balanceOf(l, ranges.lsi); return (
    <section className={`${sec} flex items-center gap-4 px-4 py-3.5`}><b className={`min-w-[58px] text-[24px] font-bold ${b == null ? "text-slate-500" : b === "ok" ? "text-[#15803d]" : "text-[#be123c]"}`}>{l == null ? "—" : `${l > 0 ? "+" : l < 0 ? "−" : ""}${Math.abs(l).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</b>
      <div className="min-w-0"><b className="block text-[14.5px] font-semibold text-[#0b1f3a]">{title}</b><p className="text-[13px] text-slate-600">{b == null ? t("balMissing") : t(`bal.${b}`)}</p></div></section>); };
  const more = formulas.filter((f) => !rows.some((q) => q.id === idOf(f)) && (f.key !== "salt" || p.water === "salt"));
  return (
    <PopLayer onClose={() => !busy && onClose()} label={t("vTitle")} z={92} className="justify-center bg-[#edf0f4] lg:bg-slate-900/45 lg:p-6">
      <div className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-[#edf0f4] lg:rounded-3xl">
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <button type="button" onClick={onClose} disabled={busy} aria-label={tc("close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#0b1f3a] hover:bg-slate-100"><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg></button>
          <div className="min-w-0 flex-1"><h2 className="truncate text-[16.5px] font-bold text-[#0b1f3a]">{p.name || t("tabPool")}</h2><p className="truncate text-[13px] text-slate-600">{t("rowSub", { gal: p.gallons.toLocaleString(tag), water: t(`water.${p.water}`).toLowerCase() })}</p></div>
        </header>
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5">
          <div className="mb-3"><div className="flex gap-1.5" aria-hidden="true">{[1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= v.step ? "bg-[#0b1f3a]" : "bg-slate-300"}`} />)}</div><p className="mt-1.5 text-[13px] font-semibold text-slate-700">{t(`step${v.step}` as never)}</p></div>
          {v.step === 1 && <div className="grid gap-3">
            <section className={`${sec} divide-y divide-slate-100`}>{EVERY.map(field)}</section>
            {showMonth ? <section className={sec}><p className="px-3.5 pt-3 text-[14px] text-slate-700"><b className="font-semibold text-[#0b1f3a]">{t("onceMonth")}</b> {due.length ? t("dueToday") : t("notDueYet")}</p><div className="divide-y divide-slate-100">{monthly.map(field)}</div></section>
              : <button type="button" onClick={() => setShowMonth(true)} className={`${pBtn} w-full`}>{t("alsoMonthly", { list: monthly.map((k) => t(`rd.${k}`)).join(", ") })}</button>}
            {ready && known("cya") == null && <p className="px-1 text-[13px] text-slate-700">{t("cyaGuess")}</p>}
            {balance(before, t("balNow"))}
          </div>}
          {v.step === 2 && <div className="grid gap-3">
            {!rows.length && <section className={`${sec} px-4 py-6 text-center`}><b className="block text-[16px] font-semibold text-[#0b1f3a]">{t(suggest ? "waterOk" : "writeYours")}</b><p className="text-[14px] text-slate-600">{t(suggest ? "nothingToday" : "writeYoursSub")}</p></section>}
            {rows.map((q) => { const u = x.unit(q.f), step = q.f.unit === "lb" ? 0.5 : 1, left = q.prod && q.prod.stock != null ? q.prod.stock - q.amount / q.prod.per_unit : null, b = q.f.key !== "custom" ? BP_FORMULA[q.f.key as DoseKey] : null; return (
              <section key={q.id} className={`${sec} px-3.5 py-3`}>
                <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><b className="block text-[15px] font-semibold leading-snug text-[#0b1f3a]">{nameOf(q.f)}{q.f.strength ? ` ${x.n(q.f.strength)}%` : ""}</b><span className="block text-[13px] text-slate-600">{q.f.key === "custom" ? q.f.name : x.title(q.f)}{q.s && b ? ` · ${t("fromTo", { a: n(readNow(q.f.key as DoseKey, w)), b: n(readNow(q.f.key as DoseKey, after)) })}` : ""}</span></div>
                  <span className="flex shrink-0"><button type="button" aria-label={t("less", { name: nameOf(q.f) })} onClick={() => setAmount(q.id, String(Math.max(0, q.amount - step)))} className={`${sq} rounded-l-xl`}>−</button>
                    <span className="flex h-12 w-[84px] flex-col items-center justify-center border-y border-slate-300 bg-white"><input aria-label={nameOf(q.f)} inputMode="decimal" value={q.raw ?? String(q.amount)} onChange={(e) => setAmount(q.id, e.target.value.replace(/[^\d.]/g, ""))} onBlur={() => setAmount(q.id, String(q.amount))} className="w-full border-0 bg-transparent p-0 text-center text-[18px] font-bold leading-tight text-[#0b1f3a] outline-none" /><span className="text-[12px] leading-none text-slate-600">{u}</span></span>
                    <button type="button" aria-label={t("more", { name: nameOf(q.f) })} onClick={() => setAmount(q.id, String(Math.min(q.max ?? Infinity, q.amount + step)))} className={`${sq} rounded-r-xl`}>+</button></span></div>
                {q.s?.capped && <p className="mt-2 border-l-4 border-[#c2570f] pl-3 text-[13.5px] text-[#0b1f3a]">{t("vCapped")}</p>}
                {q.prod ? <p className={`mt-2 text-[13px] ${left != null && left < 0 ? "font-semibold text-[#be123c]" : "text-slate-600"}`}>{left == null ? t("vNoStock") : left < 0 ? t("vShort", { n: n(-left, 2), u: q.prod.unit ?? "" }) : t("vLeft", { n: n(left, 2), u: q.prod.unit ?? "" })}</p> : <p className="mt-2 text-[13px] text-slate-600">{t("vNotLinked")}</p>}
              </section>); })}
            {adding ? <section className={`${sec} divide-y divide-slate-100`}>{more.map((f) => <button key={idOf(f)} type="button" onClick={() => { setV((o) => ({ ...o, extra: [...o.extra, idOf(f)] })); setAdding(false); }} className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2 text-left text-[15px] font-semibold text-[#0b1f3a] active:bg-slate-50"><span>{nameOf(f)}</span><span className="text-[13px] font-normal text-slate-600">{f.key === "custom" ? f.name : x.title(f)}</span></button>)}</section>
              : more.length > 0 && <button type="button" onClick={() => setAdding(true)} className={`${pBtn} w-full`}>{t("addChem")}</button>}
            {flags.includes("acid_and_chlorine") && <section className="flex gap-3 rounded-2xl border border-[#be123c] bg-white px-4 py-3.5 text-[14px] text-[#0b1f3a]"><svg viewBox="0 0 24 24" className="mt-0.5 h-[22px] w-[22px] shrink-0 text-[#b4123c]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5 21.5 20h-19zM12 10v4.5M12 17.3h.01" /></svg><p><b className="font-bold">{t("mixTitle")}</b> {t("mixText")}</p></section>}
            {flags.filter((f) => f !== "acid_and_chlorine").map((f) => <p key={f} className="border-l-4 border-[#c2570f] bg-white px-3.5 py-3 text-[14px] text-[#0b1f3a]">{t(`flag.${f}` as never)}</p>)}
            {balance(later, t("balAfter"))}
          </div>}
          {v.step === 3 && <div className="grid gap-3">
            <section className={`${sec} divide-y divide-slate-100`}>{tasks.map((k) => { const on = Boolean(v.tasks[k.id]); return (
              <button key={k.id} type="button" role="checkbox" aria-checked={on} onClick={() => setV((o) => ({ ...o, tasks: { ...o.tasks, [k.id]: !on } }))} className="flex min-h-[54px] w-full items-center gap-3.5 px-4 py-2 text-left active:bg-slate-50">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${on ? "border-[#15803d] bg-[#15803d]" : "border-slate-400"}`}>{on && <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>
                <span><b className="block text-[15px] font-semibold text-[#0b1f3a]">{taskName(k)}</b>{k.months > 0 && <span className="block text-[13px] text-slate-600">{t("dueToday")} {p.tasks_last[k.id] ? t("lastTime", { date: new Date(p.tasks_last[k.id]).toLocaleDateString(tag, { day: "numeric", month: "short" }) }) : t("neverDone")}</span>}</span>
              </button>); })}</section>
            <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto({ file: f, url: URL.createObjectURL(f) }); setErr(""); e.target.value = ""; }} />
            <button type="button" onClick={() => cam.current?.click()} className={`flex min-h-[104px] w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border bg-white text-[14.5px] font-semibold ${photo ? "border-[#15803d] text-[#15803d]" : "border-dashed border-slate-400 text-slate-700"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {photo?.url ? <img src={photo.url} alt="" className="h-44 w-full object-cover" /> : <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>}
              <span className="py-1.5">{t(photo ? "photoReady" : d.settings.photo_required ? "photoNeeded" : "photoOptional")}</span></button>
            <div><label htmlFor="pv-note" className="mb-1.5 block px-1 text-[14px] font-semibold text-slate-700">{t("noteIf")}</label><textarea id="pv-note" rows={3} maxLength={1000} value={v.note} placeholder={t("noteIfPh")} onChange={(e) => setV((o) => ({ ...o, note: e.target.value }))} className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-[16px] outline-none placeholder:text-slate-500 focus:border-[#0f766e]" /></div>
          </div>}
        </div>
        <footer className="border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          {err && <p role="alert" className="mb-2 text-[14px] font-semibold text-[#be123c]">{err}</p>}
          <div className="flex gap-2">{v.step > 1 && <button type="button" onClick={() => go(v.step - 1)} disabled={busy} className={`${pBtn} !h-[52px] flex-1`}>{tc("back")}</button>}<button type="button" onClick={next} disabled={busy} className={`${pPri} !h-[52px] flex-[2] text-[15px]`}>{busy ? tc("saving") : t(`next${v.step}` as never)}</button></div>
        </footer>
      </div>
    </PopLayer>
  );
}
const readNow = (k: DoseKey, w: PoolWater) => { const q = k === "chlorine" ? w.fc : k === "acid" || k === "soda_ash" ? w.ph : k === "bicarb" ? w.ta : k === "cya" ? w.cya : k === "calcium" ? w.ch : w.salt ?? 0; return k === "chlorine" || k === "acid" || k === "soda_ash" ? Math.round(q * 10) / 10 : Math.round(q); };

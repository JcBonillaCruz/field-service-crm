"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { useJobError } from "@/i18n/useFmt";
import { createClient } from "@/lib/supabase/client";
import { onLive } from "@/lib/live";
import { compressPhoto } from "@/lib/photo-compress";
import { removeJobFiles, signJobFiles, uploadJobFile } from "@/lib/job-storage";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { Stepper, TreeArt, tCard, tH2, tPri, tSec, tSub } from "@/components/trees/TreeBits";
import { type JobTree, type TreeDay, type TreeJobPage, SAFETY, FINALS, gearFor, isHeld, openTrees, zoneOf } from "@/lib/tree-jobs";

// =====================================================================
// Paso M.4b · El trabajo de árboles en el teléfono del líder y en la ficha de la oficina.
// Cables de luz → seguridad → cierre. Los candados de verdad están en la base (sql/paso-m.4b); aquí se explica qué falta.
// =====================================================================
export type TreeAsk = "safety" | "close" | null;
export type TreeState = { trees: boolean; safe: boolean; fill: boolean };

const Tick = () => <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
function Row({ on, label, sub, onChange, disabled, bad }: { on: boolean; label: string; sub?: string; onChange: () => void; disabled?: boolean; bad?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={onChange} className="flex min-h-[58px] w-full items-center gap-3 border-t border-[#e8edf2] px-4 py-2 text-left text-[14.5px] font-medium text-[#0b1f3a] first:border-t-0 enabled:active:bg-[#f4f7fa]">
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#15803d] bg-[#15803d]" : disabled ? "border-[#cbd5df] bg-[#f1f4f7]" : "border-[#8494a8] bg-white"}`}>{on && <Tick />}</span>
      <span className="min-w-0 flex-1">{label}{sub && <span className={`block text-[12.5px] ${bad ? "font-semibold text-[#b4123c]" : "font-normal text-[#4b5b70]"}`}>{sub}</span>}</span>
    </button>
  );
}
function Sheet({ title, sub, busy, onClose, err, foot, children }: { title: string; sub: string; busy: boolean; onClose: () => void; err: string; foot: React.ReactNode; children: React.ReactNode }) {
  const tc = useTranslations("common");
  return (
    <PopLayer onClose={() => !busy && onClose()} label={title} z={93} className="justify-center bg-[#edf0f4] lg:bg-slate-900/45 lg:p-6">
      <div className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-[#edf0f4] lg:rounded-3xl">
        <header className="flex items-center gap-1 border-b border-[#d9e0e8] bg-white px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <button type="button" onClick={onClose} disabled={busy} aria-label={tc("close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#0b1f3a] hover:bg-slate-100"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
          <div className="min-w-0"><h2 className="truncate text-[17px] font-bold leading-tight text-[#0b1f3a]">{title}</h2><p className={`truncate ${tSub}`}>{sub}</p></div>
        </header>
        <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-3 overflow-y-auto overscroll-contain px-4 py-3.5">{children}</div>
        <footer className="border-t border-[#d9e0e8] bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">{err && <p role="alert" className="mb-2 text-[14px] font-semibold text-[#b4123c]">{err}</p>}{foot}</footer>
      </div>
    </PopLayer>
  );
}

export default function TreeJob({ jobId, companyId, visitId, active = false, moreDays = false, office = false, customer, ask = null, onAsk, onGo, onState, onToast }: {
  jobId: string; companyId: string; visitId: string | null; active?: boolean; moreDays?: boolean; office?: boolean; customer: string; ask?: TreeAsk;
  onAsk?: (a: TreeAsk) => void; onGo?: (a: "start" | "finish") => void; onState?: (s: TreeState) => void; onToast: (m: string, err?: boolean) => void;
}) {
  const t = useTranslations("treeJob"), tt = useTranslations("trees"), tc = useTranslations("common");
  const tag = intlTag(useLocale()), jobErr = useJobError();
  const [d, setD] = useState<TreeJobPage | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc("tree_job_page", { p_job: jobId });
    if (error) return setFailed(true);
    setFailed(false); setD((data as TreeJobPage | null) ?? null);
  }, [jobId]);
  useEffect(() => { load(); }, [load, active]); // al empezar o terminar, los árboles que faltaron ya pasaron a otro trabajo
  useEffect(() => onLive(["tree_jobs"], () => load(), { job: jobId }), [load, jobId]);
  const day: TreeDay = (visitId && d?.days[visitId]) || {};
  const safe = Boolean(day.safe_at && Date.now() - new Date(day.safe_at).getTime() < 16 * 36e5);
  const fill = Boolean(visitId && d?.fill[visitId]);
  const st = useRef(onState); st.current = onState;
  useEffect(() => { if (d !== undefined) st.current?.({ trees: Boolean(d), safe, fill }); }, [d, safe, fill]);
  const need = (d?.trees ?? []).map((x) => x.photo).filter((p): p is string => Boolean(p && !urls[p])).join("|");
  useEffect(() => {
    if (!need) return;
    let alive = true;
    signJobFiles(jobId, need.split("|")).then((m) => { if (alive && Object.keys(m).length) setUrls((u) => ({ ...u, ...m })); });
    return () => { alive = false; };
  }, [need, jobId]);

  const save = useCallback(async (what: string, p: Record<string, unknown>, visit: string | null = visitId) => {
    const { data, error } = await createClient().rpc("tree_job_save", { p_job: jobId, p_visit: visit, p_what: what, p });
    if (error) return jobErr(error) || tc("cantSave");
    setD(data as TreeJobPage);
    return "";
  }, [jobId, visitId, jobErr, tc]);

  if (failed && !d) return <div className={`${tCard} mt-3 px-4 py-3.5`}><p className="text-[14px] text-[#0b1f3a]">{tt("loadFail")}</p><button type="button" onClick={load} className="h-10 text-[14px] font-semibold text-[#0f766e]">{t("retry")}</button></div>;
  if (!d) return null;
  const nameOf = (x: JobTree) => x.name || t("unnamed", { n: x.n });
  const workOf = (x: JobTree) => [tt(`work.${x.work}`) + (x.stump && x.work === "remove" ? ` ${tt("plusStump")}` : ""), x.work === "stump" ? "" : tt("nFeet", { n: x.height })].filter(Boolean).join(" · ");
  const when = (s: string) => new Date(s).toLocaleString(tag, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const held = d.trees.filter(isHeld), zone = zoneOf(d.trees);
  const list = Object.values(d.days), loads = list.reduce((a, x) => a + (x.loads ?? 0), 0), closed = list.some((x) => x.closed_at);
  const names = (xs: JobTree[]) => xs.map(nameOf).join(", ");
  async function lineOk(x: JobTree) {
    setBusy(x.id); const e = await save("line", { tree: x.id, ok: true }, null); setBusy("");
    onToast(e || t("lineSaved", { name: nameOf(x) }), Boolean(e));
  }
  const chip = (x: JobTree) => (x.done_at ? ["text-[#15803d] border-[#15803d]", t("stDone")] : isHeld(x) ? ["text-[#b4123c] border-[#b4123c]", t("stHold")] : null);
  const gear = gearFor(d.trees), gearOn = day.gear ?? [];
  async function toggleGear(k: string) {
    const on = gearOn.includes(k) ? gearOn.filter((x) => x !== k) : [...gearOn, k];
    setD((q) => (q && visitId ? { ...q, days: { ...q.days, [visitId]: { ...day, gear: on } } } : q));
    const e = await save("gear", { on }); if (e) { onToast(e, true); load(); }
  }

  return (
    <>
      <div className={office ? "space-y-3" : "mt-3 space-y-3"}>
        {held.length > 0 && (
          <section className="rounded-[15px] border-[1.5px] border-[#d3183f] bg-white px-4 py-3.5">
            <p className="text-[15px] font-bold text-[#0b1f3a]">{t("holdTitle", { names: names(held) })}</p>
            <p className={tSub}>{t(office ? "holdOffice" : "holdTech")}</p>
            {office && <div className="mt-2 flex flex-wrap gap-2">{held.map((x) => <button key={x.id} type="button" disabled={busy === x.id} onClick={() => lineOk(x)} className={`${tSec} !h-11 lg:!h-10`}>{held.length > 1 ? `${nameOf(x)}: ` : ""}{t("lineOkBtn")}</button>)}</div>}
          </section>
        )}
        {d.moved.map((m) => (
          <section key={m.job_id} className="rounded-[15px] border-[1.5px] border-[#d3183f] bg-white px-4 py-3.5">
            <p className="text-[15px] font-bold text-[#0b1f3a]">{t("movedTitle", { names: m.names })}</p>
            <p className={tSub}>{m.wires ? `${t("movedWires")} ` : ""}{t(m.priced ? "movedSub" : "movedCheck", { number: m.number })}</p>
            {office && <Link prefetch={false} href={`/dashboard/jobs/${m.job_id}`} className={`${tSec} mt-2 !inline-flex !h-11 lg:!h-10`}>{t("movedOpen", { number: m.number })}</Link>}
          </section>
        ))}
        <section className={`${tCard} px-4 pb-1.5 pt-3.5`}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2"><h2 className={tH2}>{tt("nTrees", { n: d.trees.length })}</h2>
            {d.parent && (office ? <Link prefetch={false} href={`/dashboard/jobs/${d.parent.id}`} className="text-[12.5px] font-semibold text-[#0f766e]">{t("from", { number: d.parent.number })}</Link> : <span className={tSub}>{t("from", { number: d.parent.number })}</span>)}</div>
          {d.trees.map((x) => { const c = chip(x), url = x.photo ? urls[x.photo] : undefined; return (
            <div key={x.id} className="flex items-center gap-3 border-t border-[#e8edf2] py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {url ? <a href={url} target="_blank" rel="noreferrer" aria-label={t("seePhoto", { name: nameOf(x) })} className="shrink-0"><img src={url} alt="" className="h-[52px] w-[52px] rounded-xl object-cover" /></a> : <TreeArt />}
              <div className="min-w-0 flex-1"><p className="text-[14.5px] font-semibold text-[#0b1f3a]">{nameOf(x)}</p><p className={tSub}>{workOf(x)}</p>
                {x.wires && !x.done_at && <p className={`text-[12.5px] font-semibold ${x.line_at ? "text-[#15803d]" : "text-[#b4123c]"}`}>{x.line_at ? t("lineOkBy", { who: x.line_by ?? "", when: when(x.line_at) }) : tt("wiresShort")}</p>}
                {x.risks.filter((r) => r !== "wires").length > 0 && !x.done_at && <p className={tSub}>{x.risks.filter((r) => r !== "wires").map((r) => tt(`risk.${r}`)).join(" · ")}</p>}</div>
              {c && <span className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-px text-[12px] font-semibold ${c[0]}`}>{c[1]}</span>}
            </div>
          ); })}
          <div className="flex items-start gap-2.5 border-t border-[#e8edf2] py-2.5">
            <div className="min-w-0 flex-1"><p className="text-[14.5px] font-semibold text-[#0b1f3a]">{tt(`wood.${d.wood}`)}</p>
              {d.wood === "haul" && <p className={tSub}>{closed ? t("loadsOut", { a: loads, b: d.loads }) : t("loadsPlan", { n: d.loads })}</p>}</div>
            {closed && d.wood === "haul" && loads > d.loads && <span className="shrink-0 rounded-lg border border-[#a34a10] px-2 py-px text-[12px] font-semibold text-[#a34a10]">{t("extra", { n: loads - d.loads })}</span>}
          </div>
          {d.permit !== "no" && !closed && <p className="border-t border-[#e8edf2] py-2.5 text-[13.5px] font-semibold text-[#a34a10]">{t(`permit.${d.permit}`)}</p>}
        </section>
        {!office && fill && !active && !closed && gear.length > 0 && (
          <section className={`${tCard} overflow-hidden`}><h2 className={`${tH2} px-4 pb-1 pt-3.5`}>{t("gearTitle")}</h2>{gear.map((k) => <Row key={k} on={gearOn.includes(k)} label={t(`gear.${k}`)} sub={t(`gearSub.${k}`)} onChange={() => toggleGear(k)} />)}</section>
        )}
        {(office || day.safe_at) && (
          <section className={`${tCard} px-4 py-3.5`}><h2 className={tH2}>{t("safety")}</h2>
            {list.filter((x) => x.safe_at).map((x) => <p key={x.safe_at} className="mt-1 text-[14px] text-[#0b1f3a]"><b className="font-semibold">{t("safeOk")}</b> · {x.safe_by}, {when(x.safe_at!)}</p>)}
            {!list.some((x) => x.safe_at) && <p className={`mt-0.5 ${tSub}`}>{t("safeNone")}</p>}
            {zone > 0 && <p className={`mt-0.5 ${tSub}`}>{tt("zone", { n: zone })}</p>}
            {list.filter((x) => x.closed_at).map((x) => <p key={x.closed_at} className="mt-1 text-[14px] text-[#0b1f3a]"><b className="font-semibold">{t(x.final?.includes("damage") ? "endOk" : "endDamage")}</b> · {x.closed_by}, {when(x.closed_at!)}{x.note ? <span className="block text-[13.5px] text-[#4b5b70]">“{x.note}”</span> : null}</p>)}
          </section>
        )}
        {!office && fill && onAsk && !closed && <button type="button" onClick={() => onAsk(active ? "close" : "safety")} className={`${tSec} w-full`}>{t(active ? "openClose" : safe ? "seeSafety" : "openSafety")}</button>}
      </div>
      {ask === "safety" && <SafetySheet d={d} safe={safe} started={active} customer={customer} nameOf={nameOf} zone={zone} save={save} onClose={() => onAsk?.(null)} onGo={() => { onAsk?.(null); onGo?.("start"); }} />}
      {ask === "close" && <CloseSheet d={d} jobId={jobId} companyId={companyId} visitId={visitId} moreDays={moreDays} customer={customer} nameOf={nameOf} workOf={workOf} save={save} onClose={() => onAsk?.(null)} onGo={() => { onAsk?.(null); onGo?.("finish"); }} />}
    </>
  );
}

type Save = (what: string, p: Record<string, unknown>) => Promise<string>;
function SafetySheet({ d, safe, customer, nameOf, zone, save, onClose, onGo }: { d: TreeJobPage; safe: boolean; started: boolean; customer: string; nameOf: (x: JobTree) => string; zone: number; save: Save; onClose: () => void; onGo: () => void }) {
  const t = useTranslations("treeJob"), tc = useTranslations("common");
  const wired = openTrees(d.trees).filter((x) => x.wires);
  const [on, setOn] = useState<string[]>(safe ? [...SAFETY] : []);
  const [line, setLine] = useState<Record<string, boolean>>(() => Object.fromEntries(wired.filter((x) => x.line_at).map((x) => [x.id, true])));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const missing = SAFETY.length - on.length, waiting = wired.filter((x) => !line[x.id]), unanswered = wired.some((x) => line[x.id] === undefined);
  const allWait = openTrees(d.trees).every((x) => x.wires && !line[x.id]);
  async function go() {
    setBusy(true); setErr("");
    for (const x of wired) if (line[x.id] !== Boolean(x.line_at) || !line[x.id]) { const e = await save("line", { tree: x.id, ok: line[x.id] }); if (e) { setErr(e); setBusy(false); return; } }
    if (allWait) { setBusy(false); return onClose(); }
    const e = await save("safety", { on });
    setBusy(false);
    if (e) return setErr(e);
    onGo();
  }
  const off = missing > 0 && !allWait;
  return (
    <Sheet title={t("safety")} sub={t("safetySub")} busy={busy} onClose={onClose} err={err}
      foot={<button type="button" disabled={busy || off || unanswered} onClick={go} className={`${tPri} w-full ${off || unanswered ? "!bg-[#5f6e83] !opacity-100" : ""}`}>
        {busy ? tc("saving") : unanswered ? t("answerWires") : allWait ? t("tellOffice") : missing ? t("missing", { n: missing }) : waiting.length ? t("startWithout", { names: waiting.map(nameOf).join(", ") }) : t("startCut")}</button>}>
      {zone > 0 && <section className={`${tCard} flex items-center gap-3.5 px-4 py-3.5`}><b className="whitespace-nowrap text-[26px] font-bold text-[#0b1f3a]">{t("feet", { n: zone })}</b><p className="text-[13.5px] text-[#0b1f3a]"><b className="font-semibold">{t("zoneTitle")}</b><br />{t("zoneSub")}</p></section>}
      {wired.map((x) => (
        <section key={x.id} className="rounded-[15px] border-[1.5px] border-[#d3183f] bg-white px-4 pb-2 pt-3.5">
          <h3 className={tH2}>{t("wiresOf", { name: nameOf(x) })}</h3><p className={`mb-1 ${tSub}`}>{t("wiresQ")}</p>
          <div role="radiogroup" aria-label={t("wiresQ")}>{[true, false].map((v) => { const sel = line[x.id] === v; return (
            <button key={String(v)} type="button" role="radio" aria-checked={sel} onClick={() => setLine((l) => ({ ...l, [x.id]: v }))} className={`flex min-h-[46px] w-full items-center gap-2.5 text-left text-[14.5px] text-[#0b1f3a] ${sel ? "font-semibold" : "font-medium"}`}>
              <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 ${sel ? "border-[#0b1f3a]" : "border-[#8494a8]"}`}>{sel && <span className="h-[11px] w-[11px] rounded-full bg-[#0b1f3a]" />}</span>{t(v ? "wiresYes" : "wiresNo")}</button>
          ); })}</div>
          {line[x.id] === false && <p className="mb-1.5 mt-1 border-t border-[#e8edf2] pt-2.5 text-[13.5px] text-[#0b1f3a]"><b className="font-bold">{t("staysHold", { name: nameOf(x) })}</b> {t(allWait ? "allHoldSub" : "staysHoldSub")}</p>}
        </section>
      ))}
      {!allWait && <section className={`${tCard} overflow-hidden`}>{SAFETY.map((k) => <Row key={k} on={on.includes(k)} label={t(`safe.${k}`)} sub={t(`safeSub.${k}`)} onChange={() => setOn((o) => (o.includes(k) ? o.filter((y) => y !== k) : [...o, k]))} />)}</section>}
      <p className={`px-1 ${tSub}`}>{customer}</p>
    </Sheet>
  );
}

type Shot = { path: string; url: string };
function CloseSheet({ d, jobId, companyId, visitId, moreDays, customer, nameOf, workOf, save, onClose, onGo }: { d: TreeJobPage; jobId: string; companyId: string; visitId: string | null; moreDays: boolean; customer: string; nameOf: (x: JobTree) => string; workOf: (x: JobTree) => string; save: Save; onClose: () => void; onGo: () => void }) {
  const t = useTranslations("treeJob"), tc = useTranslations("common"), tt = useTranslations("trees");
  const store = `bp-tree-close-${visitId}`;
  const [v, setV] = useState<{ done: string[]; loads: number; final: string[]; note: string; shots: string[] }>(() => {
    const prev = Object.entries(d.days).reduce((a, [k, x]) => a + (k === visitId ? 0 : x.loads ?? 0), 0);
    const base = { done: d.trees.filter((x) => x.done_at).map((x) => x.id), loads: Math.max(0, d.loads - prev), final: [] as string[], note: "", shots: [] as string[] };
    try { const s = JSON.parse(localStorage.getItem(store) ?? "null"); return s && Array.isArray(s.done) ? { ...base, ...s } : base; } catch { return base; }
  });
  const [seen, setSeen] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false), [up, setUp] = useState(false), [err, setErr] = useState("");
  const cam = useRef<HTMLInputElement>(null);
  // Lo que va marcando se queda en el teléfono por si se cierra la app
  useEffect(() => { try { localStorage.setItem(store, JSON.stringify(v)); } catch { /* igual */ } }, [v, store]);
  const flip = (k: "done" | "final", id: string) => { setErr(""); setV((x) => ({ ...x, [k]: x[k].includes(id) ? x[k].filter((y) => y !== id) : [...x[k], id] })); };
  const done = v.done.filter((id) => d.trees.some((x) => x.id === id && !isHeld(x))), left = d.trees.filter((x) => !done.includes(x.id));
  const damage = !v.final.includes("damage");
  const why = !done.length ? t("needTree") : !v.final.includes("clean") ? t("needClean") : damage && !v.note.trim() ? t("needDamage") : damage && !v.final.includes("shown") ? t("needShown") : "";
  async function shoot(files: File[]) {
    setUp(true); setErr("");
    for (const f of files) {
      try {
        const c = await compressPhoto(f), r = await uploadJobFile({ companyId, jobId, body: c.blob, ext: c.ext, mime: c.mime });
        if ("error" in r) { setErr(tt("ePhoto", { why: r.error })); break; }
        const { error } = await createClient().rpc("job_file_add", { p_job: jobId, p_path: r.path, p_kind: "after", p_caption: null, p_phase: null, p_file_type: "image", p_file_name: null, p_bytes: null, p_width: null, p_height: null });
        if (error) { await removeJobFiles(jobId, [r.path]); setErr(tt("ePhoto", { why: tc("cantSave") })); break; }
        setSeen((s) => [...s, { path: r.path, url: URL.createObjectURL(c.blob) }]); setV((x) => ({ ...x, shots: [...x.shots, r.path] }));
      } catch (e) { setErr(tt("ePhoto", { why: (e as Error).message })); break; }
    }
    setUp(false);
  }
  async function go() {
    if (why) return setErr(why);
    setBusy(true); setErr("");
    const e = await save("close", { done, loads: d.wood === "haul" ? v.loads : 0, final: v.final, note: v.note });
    setBusy(false);
    if (e) return setErr(e);
    try { localStorage.removeItem(store); } catch { /* igual */ }
    onGo();
  }
  return (
    <Sheet title={t("closeTitle")} sub={customer} busy={busy || up} onClose={onClose} err={err}
      foot={<button type="button" disabled={busy || up} onClick={go} className={`${tPri} w-full ${why ? "!bg-[#5f6e83]" : ""}`}>{busy ? tc("saving") : up ? tt("uploading") : t("finish")}</button>}>
      <section className={`${tCard} overflow-hidden`}><h3 className={`${tH2} px-4 pb-1 pt-3.5`}>{t("whatDone")}</h3>
        {d.trees.map((x) => <Row key={x.id} on={done.includes(x.id)} disabled={isHeld(x)} bad={isHeld(x)} label={nameOf(x)} sub={isHeld(x) ? t("holdWires") : workOf(x)} onChange={() => flip("done", x.id)} />)}
        {done.length > 0 && left.length > 0 && <p className="border-t border-[#e8edf2] px-4 py-2.5 text-[13.5px] text-[#0b1f3a]"><b className="font-bold">{t("leftTitle", { names: left.map(nameOf).join(", ") })}</b> {t(moreDays ? "leftMore" : "leftNew")}</p>}
      </section>
      <section className={`${tCard} px-4 py-3.5`}><h3 className={tH2}>{t("photos")}</h3>
        {seen.length > 0 && <div className="mt-2 grid grid-cols-3 gap-2">{seen.map((s) => /* eslint-disable-next-line @next/next/no-img-element */ <img key={s.path} src={s.url} alt="" className="aspect-[4/3] w-full rounded-xl object-cover" />)}</div>}
        {v.shots.length > seen.length && <p className={`mt-1 ${tSub}`}>{t("nPhotos", { n: v.shots.length })}</p>}
        <input ref={cam} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) shoot(f); }} />
        <button type="button" disabled={up} onClick={() => cam.current?.click()} className={`${tSec} mt-2.5 w-full !h-12`}>{up ? tt("uploading") : t(v.shots.length ? "morePhoto" : "addPhoto")}</button></section>
      {d.wood === "haul" && <section className={`${tCard} px-4`}><Stepper id="tree-loads" label={t("loads")} sub={v.loads > d.loads ? t("loadsMore", { n: d.loads }) : t("loadsQuoted", { n: d.loads })} value={v.loads} onChange={(n) => setV((x) => ({ ...x, loads: n }))} max={200} less={tt("less")} more={tt("plus")} /></section>}
      <section className={`${tCard} overflow-hidden`}><h3 className={`${tH2} px-4 pb-1 pt-3.5`}>{t("before")}</h3>
        {FINALS.map((k) => <Row key={k} on={v.final.includes(k)} label={t(`fin.${k}`)} sub={t(`finSub.${k}`)} onChange={() => flip("final", k)} />)}
        <div className="border-t border-[#e8edf2] px-4 py-3"><textarea value={v.note} maxLength={1000} rows={2} onChange={(e) => { setErr(""); setV((x) => ({ ...x, note: e.target.value })); }} aria-label={t("note")} placeholder={t("note")} className="w-full rounded-[11px] border border-[#cbd5df] bg-white px-3.5 py-2.5 text-[16px] text-[#0b1f3a] outline-none placeholder:text-[#5b6b80] focus:border-[#0b1f3a]" /></div></section>
    </Sheet>
  );
}

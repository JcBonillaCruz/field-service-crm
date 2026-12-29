"use client";

import Link from "next/link";
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import SelectMenu from "@/components/ui/SelectMenu";
import { OutlineTag, MarketingArt } from "@/components/AppIcons";
import { SeoStatus, shiftDay } from "@/lib/seo";
import { CHANNELS, hostOf } from "@/lib/seo-data";
import { AuditResult, Finding, Report, ReportData, Run, Sev, Speed, findingsOf, reportOf, uid } from "@/lib/seo-audit";
import { findingText, firstText, fixedText, goodText, nameOf, pageName, pageNote, shortName } from "@/lib/seo-audit-text";
import { Icon, IconName, PAGE, clientHref, sCard, sH2, sLink, sPri, sSec, sSub, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import { Gsc28 } from "@/components/seo/SeoCharts";
import { FaultWindow, MoveFaults, NewTask, apply, dueOf } from "@/components/seo/SeoFaults";

type F = ReturnType<typeof useSeoFmt>;
type T = (k: string, v?: Record<string, string | number>) => string;
type ClientPick = { id: string; name: string; last: string | null };
export const SEV_TONE: Record<Sev, "red" | "orange" | "gray"> = { u: "red", i: "orange", d: "gray" };
const sTitle = "mt-0.5 text-[13px] leading-[1.5] text-[#55657a]", line = "border-t border-[#edf1f3]";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

// =====================================================================
// Paso M.5d4 · Marketing → Reportes: reporte SEO en vivo. El escaneo corre en el servidor; aquí se ve por dónde va y lo que encontró.
// Las cuentas están en lib/seo-audit.ts y los textos de cada falla en lib/seo-audit-text.ts.
// =====================================================================
export default function SeoReport({ companyId, clients, first, google, speed }: { companyId: string; clients: ClientPick[]; first: ReportData | null; google: boolean; speed: boolean }) {
  const [id, setId] = useState(first?.rep.client ?? ""), [d, setD] = useState(first), [bad, setBad] = useState(false), [starting, setStarting] = useState(false), [err, setErr] = useState(""), [peek, setPeek] = useState(false);
  const [toast, say] = useSeoToast(), f = useSeoFmt(d?.today ?? new Date().toISOString().slice(0, 10)), t = useCallback<T>((k, v) => f.t(`au.${k}`, v), [f]);
  const turn = useRef(0), now = useRef(id); now.current = id;
  const load = useCallback(async (c = now.current) => {
    if (!c) return; const me = ++turn.current, { data, error } = await createClient().rpc("seo_report_get", { p_client: c });
    if (me !== turn.current || c !== now.current) return;
    if (error || !data) return setBad(true); setBad(false); setD(data as ReportData);
  }, []);
  const pick = (c: string) => { if (c === id) return; now.current = c; setId(c); setD(null); setErr(""); setPeek(false); setStarting(false); window.history.replaceState(null, "", `/dashboard/marketing/reports?client=${c}`); load(c); };
  const run = d?.rep.run ?? null, running = Boolean(run) || starting;

  // Mientras corre solo se pregunta por dónde va; al terminar se vuelve a pedir el reporte completo
  const kick = useRef(0);
  const post = useCallback(async (c: string) => { kick.current = Date.now(); const r = await fetch("/api/seo/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: c }) }).catch(() => null); return { ok: Boolean(r?.ok), error: ((await r?.json().catch(() => null)) as { error?: string } | null)?.error }; }, []);
  const look = useCallback(async () => {
    const c = now.current; if (!c) return; const { data, error } = await createClient().rpc("seo_audit_look", { p_client: c }); if (error || c !== now.current) return;
    if (!data) { setD((o) => { if (o?.rep.run) { load(c); } return o; }); return; }
    const r = data as Run; setStarting(false); setD((o) => (o ? { ...o, rep: { ...o.rep, run: r } } : o));
    if (r.quiet > 80 && Date.now() - kick.current > 60000) post(c); // se quedó parado: se le da otro empujón
  }, [load, post]);
  useEffect(() => { if (!running) return; const x = setInterval(() => { if (document.visibilityState === "visible") look(); }, 4000); return () => clearInterval(x); }, [running, look]);
  const soon = useRef<ReturnType<typeof setTimeout>>();
  useLive(["seo_audits"], () => { clearTimeout(soon.current); soon.current = setTimeout(look, 150); });
  useLive(["seo_tasks", "seo_sources", "seo_clients"], () => { if (!running) load(); });
  useEffect(() => () => clearTimeout(soon.current), []);
  async function scan() {
    if (running) return; const c = id; setErr(""); setStarting(true); setPeek(false); setTimeout(look, 900);
    const r = await post(c); if (c !== now.current) return;
    if (!r.ok && r.error) { setStarting(false); setErr(t(`err.${["NO_WEB", "NOT_ACTIVE", "TOO_SOON", "BUSY", "DAY_LIMIT", "NO_ACCESS"].includes(r.error) ? r.error : "SERVER"}`)); }
    look(); if (r.ok) { setStarting(false); load(c); }
  }
  async function stop() { const { error } = await createClient().rpc("seo_audit_stop", { p_client: id }); say(error ? f.t("loadFail") : t("stopped")); setStarting(false); load(); }

  if (!clients.length) return <div className={PAGE}><h1 className="mb-4 text-[20px] font-bold tracking-tight">{t("title")}</h1><section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><MarketingArt size={72} /><h2 className="mt-3 text-[17px] font-bold">{t("noClients")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t("noClientsS")}</p><Link prefetch={false} href="/dashboard/marketing/clients" className={`mt-5 ${sPri}`}>{t("goClients")}</Link></section></div>;
  const audit = d?.rep.audit ?? null, host = hostOf(d?.rep.web), at = (iso: string) => (f.here ? t("scanned", { day: f.stamp(iso).toLowerCase(), time: new Date(iso).toLocaleTimeString(f.tag, { hour: "numeric", minute: "2-digit" }) }) : "");
  const showRun = running && (!audit || !peek);
  return (
    <div className={PAGE}>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-72"><h1 className="text-[20px] font-bold tracking-tight">{t("title")}</h1>{d && <p className="mt-0.5 break-words text-[13px] text-[#55657a]">{[host || t("noWeb"), audit ? at(audit.at) : t("never"), audit && (d.gsc || d.rep.ga4) && t("last28")].filter(Boolean).join(" · ")}</p>}</div>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full"><div className="w-[240px] max-sm:w-full"><SelectMenu value={id} ariaLabel={t("client")} options={clients.map((c) => ({ value: c.id, label: c.name }))} onChange={pick} /></div>
          <Link prefetch={false} href={`/dashboard/marketing/reports/pdf?client=${id}`} className={`${sSec} !h-11 max-sm:w-full`}><Icon n="file" size={17} />{f.t("pdf.open")}</Link>
          {d && (audit || running) && host && <button type="button" disabled={running} onClick={scan} className={`${sPri} !h-11 max-sm:w-full`}><Icon n="refresh" size={17} />{running ? `${t("runT")}…` : t("scan")}</button>}</div>
      </header>
      {err && <p role="alert" className="mb-4 rounded-xl border border-[#e8713a] bg-white px-4 py-3 text-[13.5px] font-medium text-[#97480c]">{err}</p>}
      {d?.rep.bad && !running && !err && <p role="alert" className="mb-4 rounded-xl border border-[#e8713a] bg-white px-4 py-3 text-[13.5px] font-medium text-[#97480c]"><b className="font-semibold">{t("lastBad")}</b> {t(`err.${d.rep.bad.err}`)}</p>}
      {!d ? <p className="py-16 text-center text-[14px] text-[#55657a]">{bad ? <>{f.t("loadFail")} <button type="button" onClick={() => load()} className={sLink}>{f.t("msg.retry")}</button></> : f.t("dt.loading")}</p>
        : <>
          {running && audit && peek && <p className={`${sCard} mb-5 flex flex-wrap items-center justify-between gap-x-4 px-5 py-2.5 text-[13.5px]`}><span className="flex items-center gap-2.5"><Spin />{t("runT")}…</span><button type="button" onClick={() => setPeek(false)} className={`min-h-[40px] ${sLink}`}>{t("seeRun")}</button></p>}
          {showRun ? <Progress run={run} d={d} f={f} t={t} speed={speed} onStop={stop} onPeek={audit ? () => setPeek(true) : undefined} />
            : audit ? <Body d={d} res={audit.result} f={f} t={t} google={google} say={say} reload={() => load()} />
              : <FirstTime d={d} host={host} f={f} t={t} google={google} speed={speed} busy={running} onScan={scan} />}
        </>}
      {toast}
    </div>
  );
}
const Spin = () => <span className="inline-flex shrink-0 animate-spin [animation-duration:1.6s] motion-reduce:animate-none"><Icon n="refresh" size={20} color="#0b1f3a" width={2} /></span>;
const connectedTo = (d: ReportData, s: "gsc" | "ga4") => Boolean(s === "gsc" ? d.gsc : d.rep.ga4);
// A dónde ir para conectar: si la empresa ya entró con Google solo falta escoger la cuenta de este cliente
function ConnectLink({ d, s, t, className = "" }: { d: ReportData; s: "gsc" | "ga4"; t: T; className?: string }) {
  const has = d.rep.tools.google?.status === "ok" && d.rep.tools.google.parts[s];
  return <Link prefetch={false} href={has ? clientHref(d.rep.client, "data") : "/dashboard/marketing/connections"} className={`inline-flex min-h-[40px] items-center ${sLink} ${className}`}>{t(has ? "pickIt" : "connect")}</Link>;
}

// ---------- Primer escaneo ----------
function FirstTime({ d, host, f, t, google, speed, busy, onScan }: { d: ReportData; host: string; f: F; t: T; google: boolean; speed: boolean; busy: boolean; onScan: () => void }) {
  const row = (k: string, title: string, sub: string, ok: boolean, right?: ReactNode) => <li key={k} className={`flex flex-wrap items-center gap-x-3.5 py-3 ${line}`}><Icon n={ok ? "check" : "plug"} size={21} color={ok ? "#17803d" : "#64748b"} width={ok ? 2.2 : 1.8} /><div className="min-w-0 flex-1 basis-48"><p className="text-[14px] font-semibold">{title}</p><p className="text-[13px] text-[#55657a]">{sub}</p></div>{right}</li>;
  return (
    <section className={`${sCard} px-5 pb-5 pt-[18px]`}><h2 className={sH2}>{t("whatT")}</h2><p className={`mb-3 ${sTitle}`}>{t("whatS")}</p>
      <ul>{row("web", t("web"), host ? t("wWeb") : t("needWeb"), Boolean(host), !host && <Link prefetch={false} href={clientHref(d.rep.client)} className={`inline-flex min-h-[40px] items-center ${sLink}`}>{t("addWeb")}</Link>)}
        {speed && row("speed", t("spT"), t("wSpeed"), true)}
        {(google || d.gsc) && row("gsc", f.t("cx.gsc"), t("wGsc"), connectedTo(d, "gsc"), !connectedTo(d, "gsc") && <ConnectLink d={d} s="gsc" t={t} />)}
        {(google || d.rep.ga4) && row("ga4", "Analytics", t("wGa4"), connectedTo(d, "ga4"), !connectedTo(d, "ga4") && <ConnectLink d={d} s="ga4" t={t} />)}</ul>
      <button type="button" disabled={busy || !host} onClick={onScan} className={`mt-4 !h-11 max-sm:w-full ${sPri}`}><Icon n="refresh" size={17} />{t("scan")}</button>
    </section>);
}

// ---------- Escaneando ----------
function Progress({ run, d, f, t, speed, onStop, onPeek }: { run: Run | null; d: ReportData; f: F; t: T; speed: boolean; onStop: () => void; onPeek?: () => void }) {
  const s = run?.step ?? {}, to = { gsc: d.st.recent.gsc?.to, ga4: d.st.recent.ga4?.to };
  type R = { k: string; title: string; sub: string; st: "ok" | "on" | "wait"; pct?: number };
  const src = (k: "gsc" | "ga4", title: string): R[] => (!connectedTo(d, k) ? [] : [{ k, title, st: s.data === "ok" ? "ok" : "on", sub: s.data === "ok" ? (to[k] ? t("rUpTo", { day: f.long(to[k]!) }) : t("rNoData")) : t("rData") }]);
  const w = s.web, v = s.speed, full = Boolean(w && w.n >= w.of), fast = Boolean(v && v.n >= v.of);
  const rows: R[] = [...src("gsc", f.t("cx.gsc")), ...src("ga4", "Analytics"),
    { k: "web", title: t("web"), st: s.end || full ? "ok" : s.map ? "on" : "wait", pct: w && !full ? (w.n / w.of) * 100 : undefined, sub: w ? `${t("rWeb", { n: w.n, of: w.of })}${w.now && !full ? ` · ${w.now}` : ""}` : s.map ? t("rMap") : t("rWait") },
    ...(speed ? [{ k: "speed", title: t("spT"), st: s.end || fast ? "ok" : v ? "on" : "wait", pct: v && !fast ? (v.n / v.of) * 100 : undefined, sub: v ? t("rSpeed", { n: v.n, of: v.of }) : t("rWait") } as R] : []),
    { k: "end", title: t("rEnd"), st: s.end ? "on" : "wait", sub: t(s.end ? "rEndOn" : "rEndS") }];
  return (
    <section aria-live="polite" className={`${sCard} px-5 py-[18px]`}><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0 flex-1 basis-60"><h2 className={sH2}>{t("runT")}</h2><p className={sTitle}>{t("runS")}</p></div>{run && <button type="button" onClick={onStop} className={`${sSec} max-sm:w-full`}>{t("stop")}</button>}</div>
      <ul className="mt-3">{rows.map((r) => <li key={r.k} className={`flex flex-wrap items-center gap-x-3.5 gap-y-2 py-3 ${line}`}>{r.st === "ok" ? <Icon n="check" size={21} color="#17803d" width={2.2} /> : r.st === "on" ? <Spin /> : <Icon n="clock" size={21} color="#7b8b9a" />}<div className="min-w-0 flex-1 basis-48"><p className="text-[14px] font-semibold">{r.title}</p><p className="truncate text-[13px] text-[#55657a]">{r.sub}</p></div>
        {r.pct !== undefined && <div role="progressbar" aria-label={r.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.pct)} className="h-2 w-[200px] overflow-hidden rounded-full bg-[#e3e9ec] max-sm:w-full"><div className="h-full bg-[#0b1f3a] transition-[width] duration-500" style={{ width: `${r.pct}%` }} /></div>}</li>)}</ul>
      {onPeek && <p className={`flex flex-wrap items-center gap-x-2 pt-2 text-[13px] text-[#55657a] ${line}`}>{t("meanwhile")} <button type="button" onClick={onPeek} className={`min-h-[40px] ${sLink}`}>{t("seeRep")}</button></p>}
    </section>);
}

// ---------- El reporte ----------
function Body({ d, res, f, t, google, say, reload }: { d: ReportData; res: AuditResult; f: F; t: T; google: boolean; say: (m: string) => void; reload: () => void }) {
  const es = useLocale() === "es", r = useMemo(() => reportOf(d), [d]), [open, setOpen] = useState<Finding | null>(null), [moving, setMoving] = useState(false), [busy, setBusy] = useState("");
  const month = r.pm ? f.month(r.pm) : undefined, seen = useMemo(() => new Map(r.pages.map((p) => [p.k, p])), [r]), ctx = { es, seen, month, asked: r.asked }, tasks = useMemo(() => new Map(d.rep.tasks.map((x) => [x.sid, x])), [d]);
  const url = (k: string) => { const p = res.pages.find((x) => x.k === k); return p?.u ?? `https://${res.host}${k}`; };
  const taskFor = (x: Finding): NewTask => { const a = findingText(x, { ...ctx, es: true, month: undefined }), b = findingText(x, { ...ctx, es: false, month: undefined }), me = es ? a : b; return { id: x.id, kind: "web", title: me.t, other: (es ? b : a).t, due: dueOf(d.today, x.sev), note: [me.now, ...me.put.map((p) => `• ${p}`), me.keep && `${t("dKeep")}: ${me.keep}`, ...me.where.filter((w) => w.k).slice(0, 12).map((w) => url(w.k!))] }; };
  async function make(list: NewTask[], key: string) { if (busy) return false; setBusy(key); const n = await apply(d.rep.client, list, es); setBusy(""); say(n === null ? f.t("loadFail") : n ? t("made") : t("madeOld")); reload(); return n !== null; }
  const btn = (id: string, task: () => NewTask, wide = false) => <TaskButton st={tasks.get(id)?.status} href={clientHref(d.rep.client, "work")} busy={busy === id} t={t} wide={wide} onMake={() => make([task()], id)} />;

  const { g28, visits } = r, us = r.findings, cnt = (s: Sev) => us.filter((x) => x.sev === s).length, nums = { u: cnt("u"), i: cnt("i"), d: cnt("d") };
  const n = (x: number) => x.toLocaleString("en-US"), was = (x: number | undefined) => (x === undefined ? t("in28") : t("was28", { n: n(x) }));
  const cards = [...(g28 ? [{ k: "rep-gsc", label: t("kClicks"), v: n(g28.now.c), s: was(g28.was?.c) }, { k: "rep-gsc", label: t("kViews"), v: n(g28.now.i), s: was(g28.was?.i) }] : []), ...(visits ? [{ k: "rep-ga4", label: t("kVisits"), v: n(visits[0]), s: was(visits[1]) }] : []), { k: "rep-faults", label: t("kFaults"), v: String(us.length), s: us.length ? t(nums.u ? "faultsU" : "faultsS", nums) : t("none") }];
  const sp = new Set(res.speed.map((s) => s.k)).size;
  const srcs: { k: string; ok: boolean; text: string; href?: string }[] = [
    ...(google || d.gsc ? [d.gsc && !d.rep.errs.gsc && g28 ? { k: "gsc", ok: true, text: t("sGsc", { day: f.short(g28.to) }) } : { k: "gsc", ok: false, text: t(d.gsc ? "sErr" : "sOff", { x: f.t("cx.gsc") }), href: d.gsc ? "/dashboard/marketing/connections" : undefined }] : []),
    ...(google || d.rep.ga4 ? [d.rep.ga4 && !d.rep.errs.ga4 && d.st.recent.ga4 ? { k: "ga4", ok: true, text: t("sGa4", { day: f.short(d.st.recent.ga4.to) }) } : { k: "ga4", ok: false, text: t(d.rep.ga4 ? "sErr" : "sOff", { x: "Analytics" }), href: d.rep.ga4 ? "/dashboard/marketing/connections" : undefined }] : []),
    { k: "web", ok: true, text: res.known > res.read ? t("sWebOf", { n: res.read, of: res.known }) : t("sWeb", { n: res.read }) }, ...(sp ? [{ k: "speed", ok: true, text: t("sSpeed", { n: sp }) }] : [])];
  const ga28 = d.rep.daily.ga4?.tot?.["28"], hasGa = Boolean(visits || r.ch), mobile = res.speed.find((s) => s.k === "/" && s.dev === "m") ?? null, desk = res.speed.find((s) => s.k === "/" && s.dev === "d") ?? null, hasSp = Boolean(mobile || desk);
  const hasTask = (x: Finding) => { const s = tasks.get(x.id)?.status; return Boolean(s && s !== "done"); }, left = us.filter((x) => !hasTask(x));
  return (
    <div className="flex flex-col gap-5">
      <ul className="flex flex-wrap gap-x-[22px] gap-y-1.5 text-[12.5px] text-[#55657a]">{srcs.map((s) => <li key={s.k} className="inline-flex items-center gap-1.5"><Icon n={s.ok ? "check" : "plug"} size={16} color="#64748b" width={s.ok ? 2 : 1.8} />{s.text}{!s.ok && (s.href ? <Link prefetch={false} href={s.href} className={sLink}>{t("connect")}</Link> : <ConnectLink d={d} s={s.k as "gsc"} t={t} className="!min-h-0 !text-[12.5px]" />)}</li>)}</ul>
      <div className={`grid grid-cols-2 gap-3.5 ${cards.length === 4 ? "lg:grid-cols-4" : cards.length === 3 ? "lg:grid-cols-3" : cards.length === 1 ? "!grid-cols-1" : ""}`}>{cards.map((c) => <button key={c.label} type="button" onClick={() => go(c.k)} className={`${sCard} min-w-0 px-[18px] py-[15px] text-left transition-colors hover:border-[#0b1f3a]`}><span className="block text-[13px] font-semibold">{c.label}</span><span className="block text-[26px] font-bold tabular-nums leading-[1.25]">{c.v}</span><span className="block text-[12.5px] text-[#55657a]">{c.s}</span></button>)}</div>
      {res.diff && <Changes res={res} diff={res.diff} f={f} t={t} es={es} ctx={ctx} work={clientHref(d.rep.client, "work")} onOpen={setOpen} />}

      <section className={`${sCard} px-5 pb-1.5 pt-[18px]`}><h2 className={sH2}>{t("firstT")}</h2><p className={sTitle}>{t("firstS")}</p>
        {!r.first.length ? <p className={`mt-2.5 py-6 text-center text-[13.5px] text-[#55657a] ${line}`}>{t("firstNone")}</p> : <ol className="mt-2.5">{r.first.map((x, i) => { const tx = firstText(x, ctx), from = x.from.map((k) => t(`fr.${k}`)), head = "text-left text-[14.5px] font-semibold";
          const task = (): NewTask => { if (x.finding) return taskFor(x.finding); const a = firstText(x, { ...ctx, es: true }), b = firstText(x, { ...ctx, es: false }), me = es ? a : b; return { id: x.id, kind: "web", title: me.t, other: (es ? b : a).t, due: dueOf(d.today, x.sev), note: [me.s, ...me.put.map((p) => `• ${p}`), x.words?.join("\n") ?? "", x.url ?? ""] }; };
          return <li key={x.id} className={`flex flex-wrap items-start gap-x-3.5 gap-y-2.5 py-3.5 ${line}`}><span className="w-[18px] shrink-0 text-[17px] font-bold leading-6">{i + 1}</span>
            <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-40px)] sm:basis-80"><div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">{x.finding ? <button type="button" onClick={() => setOpen(x.finding!)} className={`${head} hover:text-[#0f766e]`}>{tx.t}</button> : x.url ? <a href={x.url} target="_blank" rel="noreferrer" className={`${head} hover:text-[#0f766e]`}>{tx.t}</a> : <span className={head}>{tx.t}</span>}<OutlineTag tone={SEV_TONE[x.sev]}>{t(`sev.${x.sev}`)}</OutlineTag></div><p className="mt-0.5 break-words text-[13px] leading-[1.5] text-[#55657a]">{tx.s}</p><p className={`mt-0.5 ${sSub}`}>{t("from", { x: from.length > 1 ? t("and", { a: from[0], b: from[1] }) : from[0] })}</p></div>
            <span className="max-sm:pl-8">{btn(x.id, task)}</span></li>; })}</ol>}
      </section>

      {g28 && <Gsc28 d={g28} f={f} more={<Link prefetch={false} href={clientHref(d.rep.client, "data")} className={`inline-flex min-h-[40px] items-center ${sLink}`}>{t("goData")}</Link>} />}
      {r.words.length > 0 && <Words r={r} d={d} f={f} t={t} es={es} />}
      {r.pages.length > 0 && <Pages r={r} res={res} f={f} t={t} es={es} />}
      {(hasGa || hasSp) && <div className={`grid grid-cols-1 gap-5 ${hasGa && hasSp ? "lg:grid-cols-2" : ""}`}>
        {hasGa && <section id="rep-ga4" className={`${sCard} min-w-0 scroll-mt-4 px-5 pb-4 pt-[18px]`}><h2 className={sH2}>Analytics</h2>{d.st.recent.ga4 && <p className={sTitle}>{t("gaS", { a: f.long(shiftDay(d.st.recent.ga4.to, -27)), b: f.long(d.st.recent.ga4.to) })}</p>}
          {visits && <div className="mt-2.5 flex flex-wrap gap-x-7 gap-y-2">{[[visits[0], "visits"], ...(ga28 ? [[ga28[1], "people"], [ga28[2], "fresh"]] : [])].map(([x, k]) => <div key={k}><p className="text-[24px] font-medium tabular-nums leading-tight">{n(Number(x))}</p><p className="text-[12.5px] text-[#55657a]">{t(String(k))}</p></div>)}</div>}
          {r.ch && <><p className="mb-1.5 mt-3 text-[13px] text-[#55657a]">{t("where", { m: f.month(r.ch.m) })}</p><Bars ch={r.ch.ch} f={f} /></>}</section>}
        {hasSp && <SpeedCard mobile={mobile} desk={desk} all={res.speed} t={t} es={es} />}</div>}

      <section id="rep-faults" className={`${sCard} scroll-mt-4 px-5 pb-1.5 pt-[18px]`}><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0 flex-1 basis-60"><h2 className={sH2}>{t("fT")}</h2><p className={sTitle}>{us.length ? t("fS", { n: us.length, p: res.read }) : t("fS0", { p: res.read })}{res.known > res.read && res.known > 60 ? ` ${t("fOf", { of: res.known })}` : ""}{res.noMap ? ` ${t("noMap")}` : ""}</p></div>
        {us.length > 0 && (left.length ? <button type="button" onClick={() => setMoving(true)} className={`${sSec} max-sm:w-full`}>{t("move")}</button> : <span className="inline-flex min-h-[40px] items-center gap-2 text-[13.5px] font-semibold"><Icon n="check" size={18} color="#17803d" width={2.4} />{t("allIn")}</span>)}</div>
        <ul className="mt-2.5">{us.map((x) => { const tx = findingText(x, ctx); return <li key={x.id}><button type="button" onClick={() => setOpen(x)} className={`group flex w-full items-start gap-3.5 py-3 text-left ${line}`}><span className="mt-0.5"><Icon n="warn" size={18} color="#64748b" /></span><span className="min-w-0 flex-1"><span className="block break-words text-[14px] font-semibold leading-[1.4] group-hover:text-[#0f766e]">{tx.t}</span><span className="line-clamp-2 break-words text-[13px] leading-[1.5] text-[#55657a]">{tx.s}</span><span className="mt-1.5 inline-flex sm:hidden"><OutlineTag tone={SEV_TONE[x.sev]}>{t(`sev.${x.sev}`)}</OutlineTag></span></span>{hasTask(x) && <span title={t("see")} className="mt-0.5"><Icon n="board" size={17} color="#0f766e" /></span>}<span className="max-sm:hidden"><OutlineTag tone={SEV_TONE[x.sev]}>{t(`sev.${x.sev}`)}</OutlineTag></span><span className="mt-1 text-[#55657a]"><Icon n="right" size={16} /></span></button></li>; })}</ul>
      </section>
      {res.good.length > 0 && <section className={`${sCard} px-5 pb-1.5 pt-[18px]`}><h2 className={`mb-2.5 ${sH2}`}>{t("goodT")}</h2><ul>{res.good.map((g) => <li key={g.k} className={`flex gap-3.5 py-3 text-[13.5px] leading-[1.5] ${line}`}><Icon n="check" size={19} color="#64748b" width={2.2} /><span>{goodText(g, es)}</span></li>)}</ul></section>}

      {open && <FaultWindow x={open} text={findingText(open, ctx)} t={t} url={url} onClose={() => setOpen(null)} action={us.some((y) => y.id === open.id) ? <TaskButton main st={tasks.get(open.id)?.status} href={clientHref(d.rep.client, "work")} busy={busy === open.id} t={t} wide onMake={async () => { if (await make([taskFor(open)], open.id)) setOpen(null); }} /> : null} />}
      {moving && <MoveFaults list={left.map((x) => ({ ...taskFor(x), sev: x.sev }))} clientId={d.rep.client} es={es} f={f} t={t} onClose={() => setMoving(false)} onDone={(k) => { say(f.t("sg.moved", { n: k })); reload(); }} />}
    </div>
  );
}
function TaskButton({ st, href, busy, t, onMake, wide, main }: { st?: SeoStatus; href: string; busy: boolean; t: T; onMake: () => void; wide?: boolean; main?: boolean }) {
  const c = `${main ? sPri : sSec} ${wide ? "max-sm:flex-1" : ""}`;
  return st && st !== "done" ? <Link prefetch={false} href={href} className={`${sSec} ${wide ? "max-sm:flex-1" : ""}`}><Icon n="check" color="#17803d" width={2.4} />{t("see")}</Link> : <button type="button" disabled={busy} onClick={onMake} className={c}>{t("mk")}</button>;
}

// ---------- Qué cambió ----------
function Changes({ res, diff, f, t, es, ctx, work, onOpen }: { res: AuditResult; diff: NonNullable<AuditResult["diff"]>; f: F; t: T; es: boolean; ctx: Parameters<typeof findingText>[1]; work: string; onOpen: (x: Finding) => void }) {
  const [all, setAll] = useState(false), day = (iso: string) => { const x = new Date(iso); return f.here ? f.long(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`) : ""; };
  const same = new Set(diff.same), fresh = new Set(diff.fresh), back = new Set(res.back ?? []), fixed = findingsOf(diff.fixed), stay = findingsOf(res.units.filter((u) => same.has(uid(u)))), news = findingsOf(res.units.filter((u) => fresh.has(uid(u))));
  const isBack = (x: Finding) => back.has(x.id) || x.units.some((u) => back.has(uid(u)));
  type R = { k: string; icon: IconName; color: string; title: string; sub: string; x?: Finding; right?: ReactNode };
  const rows: R[] = [...fixed.map((x): R => ({ k: `a${x.id}`, icon: "check", color: "#17803d", title: fixedText(x, es), sub: x.units[0].at.length > 1 ? t("checkedN", { n: new Set(x.units.flatMap((u) => u.at)).size }) : t("checked") })),
    ...[...stay].sort((a, b) => Number(isBack(b)) - Number(isBack(a))).map((x): R => ({ k: `b${x.id}`, icon: "send", color: "#b34a17", title: findingText(x, ctx).t, sub: t(isBack(x) ? "back" : "still"), x, right: isBack(x) ? <Link prefetch={false} href={work} className={`inline-flex min-h-[40px] items-center ${sLink}`}>{t("see")}</Link> : undefined })),
    ...news.map((x): R => ({ k: `c${x.id}`, icon: "plus", color: "#b42318", title: findingText(x, ctx).t, sub: findingText(x, ctx).s, x, right: <OutlineTag tone={SEV_TONE[x.sev]}>{t(`sev.${x.sev}`)}</OutlineTag> }))];
  // Primero lo que importa: arregladas, las que regresaron y las nuevas; las que siguen igual se abren aparte
  const main = rows.filter((r) => !r.k.startsWith("b") || r.right), list = all ? rows : main.slice(0, 8), rest = rows.length - list.length;
  return (
    <section className={`${sCard} px-5 pb-2 pt-[18px]`}><h2 className={sH2}>{t("diffT", { day: day(diff.at) })}</h2>
      <div className="flex flex-wrap gap-x-6 gap-y-3 py-3.5">{([[fixed.length, "fixed"], [stay.length, "same"], [news.length, "freshN"]] as const).map(([n, k]) => <div key={k} className="flex-1 basis-[88px]"><p className="text-[26px] font-bold tabular-nums leading-tight">{n}</p><p className="text-[13px] text-[#55657a]">{t(k, { n })}</p></div>)}</div>
      {!fixed.length && !news.length && <p className={`py-3 text-[13.5px] text-[#55657a] ${line}`}>{t("nothing")}</p>}
      <ul>{list.map((r) => <li key={r.k} className={`flex flex-wrap items-center gap-x-3.5 gap-y-1.5 py-3 ${line}`}><Icon n={r.icon === "send" ? "right" : r.icon} size={20} color={r.color} width={2} /><div className="min-w-0 flex-1 basis-48">{r.x ? <button type="button" onClick={() => onOpen(r.x!)} className="block text-left text-[14px] font-semibold hover:text-[#0f766e]">{r.title}</button> : <p className="text-[14px] font-semibold">{r.title}</p>}<p className="break-words text-[13px] leading-[1.5] text-[#55657a]">{r.sub}</p></div>{r.right}</li>)}</ul>
      {diff.unsure > 0 && <p className={`py-2.5 ${sSub} ${line}`}>{t("unsure", { n: diff.unsure })}</p>}
      {(rest > 0 || all) && rows.length > main.slice(0, 8).length && <button type="button" onClick={() => setAll(!all)} className={`min-h-[40px] ${sLink}`}>{all ? t("less") : t("more", { n: rest })}</button>}
    </section>);
}

// ---------- Palabras ----------
const th = "px-2.5 py-2.5 text-[12.5px] font-semibold text-[#55657a]", td = `${line} px-2.5 py-3 align-top text-[13.5px] leading-[1.4]`, num = "text-right tabular-nums";
function Words({ r, d, f, t, es }: { r: Report; d: ReportData; f: F; t: T; es: boolean }) {
  const [all, setAll] = useState(false), list = all ? r.words : r.words.slice(0, 7), rest = r.words.length - 7;
  const todo = (w: Report["words"][number]) => t(`td.${w.todo.key}`, { ...w.todo.v, p: w.todo.page ? nameOf(w.todo.page, w.todo.url, es) : "" });
  return (
    <section className={`${sCard} pb-1.5 pt-[18px]`}><div className="flex flex-wrap items-center justify-between gap-x-3 px-5 pb-1.5"><div className="min-w-0"><h2 className={sH2}>{t("wordsT")}</h2><p className={sTitle}>{r.wmWas ? t("wordsS", { a: f.month(r.wm!), b: f.month(r.wmWas) }) : t("wordsS1", { a: f.month(r.wm!) })}</p></div><Link prefetch={false} href={clientHref(d.rep.client, "local")} className={`inline-flex min-h-[40px] items-center ${sLink}`}>{t("goLocal")}</Link></div>
      <div className="hidden px-2.5 md:block"><table className="w-full table-fixed border-separate border-spacing-0"><thead><tr><th scope="col" className={`w-[31%] text-left ${th}`}>{t("word")}</th><th scope="col" className={`w-[8%] text-right ${th}`}>{t("pos")}</th><th scope="col" className={`w-[9%] text-right ${th}`}>{t("was")}</th><th scope="col" className={`w-[12%] text-right ${th}`}>{t("views")}</th><th scope="col" className={`w-[8%] text-right ${th}`}>{t("clicks")}</th><th scope="col" className={`text-left ${th}`}>{t("todo")}</th></tr></thead>
        <tbody>{list.map((w) => <tr key={w.k}><th scope="row" className={`break-words text-left font-semibold ${td}`}>{w.k}</th><td className={`${td} ${num}`}>{w.p.toFixed(1)}</td><td className={`${td} ${num}`}>{w.was === null ? (r.wmWas ? t("new") : "—") : w.was.toFixed(1)}</td><td className={`${td} ${num}`}>{w.i.toLocaleString("en-US")}</td><td className={`${td} ${num}`}>{w.c}</td><td className={td}>{todo(w)}</td></tr>)}</tbody></table></div>
      <ul className="px-5 md:hidden">{list.map((w) => <li key={w.k} className={`py-3 ${line}`}><p className="break-words text-[14px] font-semibold">{w.k}</p><p className="text-[13px] text-[#55657a]">{t("wm", { p: w.p.toFixed(1), was: w.was === null ? (r.wmWas ? t("new") : "—") : t("wasX", { x: w.was.toFixed(1) }), i: w.i })}</p><p className="text-[13.5px]">{todo(w)}</p></li>)}</ul>
      {rest > 0 && <button type="button" onClick={() => setAll(!all)} className={`mx-5 min-h-[40px] ${sLink}`}>{all ? t("less") : t("more", { n: rest })}</button>}
    </section>);
}

// ---------- Páginas ----------
function Pages({ r, res, f, t, es }: { r: Report; res: AuditResult; f: F; t: T; es: boolean }) {
  const [all, setAll] = useState(false), list = all ? r.pages : r.pages.slice(0, 6), rest = r.pages.length - 6, read = new Map(res.pages.map((p) => [p.k, p]));
  const note = (k: string) => { const p = read.get(k); return pageNote(k, res.units, es) || (p ? (p.h1 ? t("cleanH", { h: p.h1, f: p.faq }) : t("clean")) : gone.has(k) ? goneText(gone.get(k)!) : t("notRead")); }, gone = new Map((res.gone ?? []).map((x) => [x[0], x])), goneText = (x: NonNullable<AuditResult["gone"]>[number]) => (x[2] ? t("goesTo", { x: x[2] }) : t(x[1] === 410 ? "removed" : "g404")), label = (p: Report["pages"][number]) => shortName(p.k, es);
  return (
    <section className={`${sCard} pb-1.5 pt-[18px]`}><div className="px-5 pb-1.5"><h2 className={sH2}>{t("pagesT")}</h2><p className={sTitle}>{t("pagesS", { m: cap(f.month(r.pm!)) })}</p></div>
      <div className="hidden px-2.5 md:block"><table className="w-full table-fixed border-separate border-spacing-0"><thead><tr><th scope="col" className={`w-[26%] text-left ${th}`}>{t("page")}</th><th scope="col" className={`w-[12%] text-right ${th}`}>{t("views")}</th><th scope="col" className={`w-[9%] text-right ${th}`}>{t("clicks")}</th><th scope="col" className={`w-[9%] text-right ${th}`}>{t("pos")}</th><th scope="col" className={`text-left ${th}`}>{t("found")}</th></tr></thead>
        <tbody>{list.map((p) => <tr key={p.k}><th scope="row" className={`text-left font-semibold ${td}`}><a href={p.u} target="_blank" rel="noreferrer" title={p.k} className="block break-words hover:text-[#0f766e]">{label(p)}</a></th><td className={`${td} ${num}`}>{p.i.toLocaleString("en-US")}</td><td className={`${td} ${num}`}>{p.c}</td><td className={`${td} ${num}`}>{p.p.toFixed(1)}</td><td className={`break-words ${td}`}>{note(p.k)}</td></tr>)}</tbody></table></div>
      <ul className="px-5 md:hidden">{list.map((p) => <li key={p.k} className={`py-3 ${line}`}><a href={p.u} target="_blank" rel="noreferrer" className="block break-words text-[14px] font-semibold">{label(p)}</a><p className="text-[13px] text-[#55657a]">{t("pm", { i: p.i, c: p.c, p: p.p.toFixed(1) })}</p><p className="break-words text-[13.5px]">{note(p.k)}</p></li>)}</ul>
      {rest > 0 && <button type="button" onClick={() => setAll(!all)} className={`mx-5 min-h-[40px] ${sLink}`}>{all ? t("less") : t("more", { n: rest })}</button>}
    </section>);
}
function Bars({ ch, f }: { ch: NonNullable<Report["ch"]>["ch"]; f: F }) {
  const l = CHANNELS.map((c) => ({ c, n: ch[c] ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n), top = Math.max(1, ...l.map((x) => x.n));
  return <ul>{l.map((x) => <li key={x.c} className="grid min-h-[34px] grid-cols-[minmax(110px,36%)_1fr] items-center gap-3 text-[13px]"><span className="font-medium leading-tight">{f.t(`dt.ch.${x.c}`)}</span><span className="flex items-center pr-9"><span className="block h-6 shrink-0 bg-[#1a73e8]" style={{ width: `${Math.max(1, (x.n / top) * 100)}%` }} /><b className="ml-2 font-semibold tabular-nums">{x.n.toLocaleString("en-US")}</b></span></li>)}</ul>;
}

// ---------- Velocidad: los mismos colores y cortes que usa Google ----------
const SC = (n: number) => (n >= 90 ? "#17803d" : n >= 50 ? "#e8710a" : "#c5221f");
function SpeedCard({ mobile, desk, all, t, es }: { mobile: Speed | null; desk: Speed | null; all: Speed[]; t: T; es: boolean }) {
  const ring = (s: Speed | null, label: string) => s && <div className="flex items-center gap-3"><span role="img" aria-label={`${label}: ${s.s}`} className="relative flex h-16 w-16 items-center justify-center"><svg aria-hidden="true" viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="6"><circle cx="32" cy="32" r="28" stroke="#e8edf0" /><circle cx="32" cy="32" r="28" stroke={SC(s.s)} strokeLinecap="round" strokeDasharray={175.93} strokeDashoffset={175.93 * (1 - s.s / 100)} /></svg><b className="text-[17px] font-bold tabular-nums">{s.s}</b></span><span className="text-[14px] font-semibold">{label}</span></div>;
  const m = mobile ?? desk!, desktop = !mobile, lv = (v: number, a: number, b: number) => (v <= a ? "g" : v <= b ? "m" : "b"), C = { g: "#17803d", m: "#b34a17", b: "#c5221f" };
  const rows = [m.lcp !== null && { k: "lcp", v: `${(m.lcp / 1000).toFixed(1)} s`, l: lv(m.lcp, desktop ? 1200 : 2500, desktop ? 2400 : 4000) }, m.cls !== null && { k: "cls", v: m.cls.toFixed(2), l: lv(m.cls, 0.1, 0.25) }, m.tbt !== null && { k: "tbt", v: `${m.tbt} ms`, l: lv(m.tbt, desktop ? 150 : 200, desktop ? 350 : 600) }].filter(Boolean) as { k: string; v: string; l: "g" | "m" | "b" }[];
  const worst = all.filter((s) => s.dev === "m" && s.k !== "/").sort((a, b) => a.s - b.s)[0];
  return (
    <section id="rep-speed" className={`${sCard} min-w-0 px-5 pb-3 pt-[18px]`}><h2 className={sH2}>{t("spT")}</h2><p className={sTitle}>{t("spS")}</p><div className="my-3 flex flex-wrap gap-x-8 gap-y-3">{ring(mobile, t("phone"))}{ring(desk, t("desk"))}</div>
      <dl>{rows.map((r) => <div key={r.k} className={`flex items-center justify-between gap-3 py-2.5 text-[13.5px] ${line}`}><dt>{t(r.k)}</dt><dd className="shrink-0 font-semibold tabular-nums" style={{ color: C[r.l] }}>{r.v} · {t(r.k === "cls" && r.l === "b" ? "bCls" : r.l)}</dd></div>)}</dl>
      {worst && mobile && worst.s < mobile.s && <p className={`pt-2.5 ${sSub} ${line}`}>{t("worst", { p: pageName(worst.k, es), n: worst.s })}</p>}
    </section>);
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { LEAD_SELECT, Lead } from "@/lib/booking";
import { QuoteSettings, money } from "@/lib/sales";
import { logActivity } from "@/lib/sales-client";
import { askConfirm } from "@/lib/confirm";
import { Card, LOST_REASONS, OPEN_STAGES, PIPE_QUOTE_SELECT, PipeQuote, STAGES, Stage, buildCards, dropAction } from "@/lib/pipeline";
import LeadPanel, { SourceBadge, useAgo, useConvertLead } from "@/components/jobs/leads/LeadKit";
import SelectMenu from "@/components/ui/SelectMenu";
import { useSwipe } from "@/components/ui/useSwipe";
import PipelineSettings from "@/components/pipeline/PipelineSettings";
import { PipelineArt } from "@/components/pipeline/PipelineArt";
import { onLive } from "@/lib/live";

// =====================================================================
// Paso 11.6 · Tablero de ventas: Lead nuevo → Contactado → Cotización enviada → Seguimiento → Ganado / Perdido
// Las tarjetas se mueven solas (según el lead y la cotización). También se pueden arrastrar (computadora)
// o mover con "Mover a…" (celular); cada movimiento hace el cambio real (contactado, aceptada, rechazada…).
// =====================================================================
const COLOR: Record<Stage, { dot: string; stripe: string; soft: string; text: string }> = {
  new: { dot: "#14a39a", stripe: "border-l-[#14a39a]", soft: "bg-[#f0fbf8]", text: "text-[#0f766e]" },
  contacted: { dot: "#3b82f6", stripe: "border-l-[#3b82f6]", soft: "bg-[#f1f6ff]", text: "text-[#1d4ed8]" },
  sent: { dot: "#6366f1", stripe: "border-l-[#6366f1]", soft: "bg-[#f3f3ff]", text: "text-[#4338ca]" },
  followup: { dot: "#f59e0b", stripe: "border-l-[#f59e0b]", soft: "bg-[#fffaf0]", text: "text-[#b45309]" },
  won: { dot: "#16a34a", stripe: "border-l-[#16a34a]", soft: "bg-[#f0fdf4]", text: "text-[#15803d]" },
  lost: { dot: "#94a3b8", stripe: "border-l-[#94a3b8]", soft: "bg-slate-50", text: "text-slate-500" },
};
const PERIODS = ["30", "90", "365", "year"] as const;
type Period = (typeof PERIODS)[number];

export default function PipelineBoard({ companyId, actor, initialLeads, initialQuotes, settings: initialSettings, canSetup }: {
  companyId: string; actor: string; initialLeads: Lead[]; initialQuotes: PipeQuote[]; settings: QuoteSettings; canSetup: boolean;
}) {
  const t = useTranslations("pipeline");
  const tc = useTranslations("common");
  const router = useRouter();
  const ago = useAgo();
  const convert = useConvertLead();
  const sb = useMemo(() => createClient(), []);
  const [leads, setLeads] = useState(initialLeads);
  const [quotes, setQuotes] = useState(initialQuotes);
  const [settings, setSettings] = useState<QuoteSettings>(initialSettings);
  const [period, setPeriod] = useState<Period>("30");
  const [q, setQ] = useState("");
  const [src, setSrc] = useState<string | null>(null); // Paso F.1: ver solo lo que llegó de un lugar (Facebook, Google…)
  const [tab, setTab] = useState<Stage>("new");
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [lead, setLead] = useState<Lead | null>(null);
  const [lost, setLost] = useState<Card | null>(null);
  const [moveFor, setMoveFor] = useState<Card | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState("");

  const say = (m: string) => { setToast(m); window.setTimeout(() => setToast(""), 3200); };

  // ---------- Datos en vivo ----------
  const reload = useCallback(async () => {
    const since = new Date(Date.now() - 400 * 86400000).toISOString();
    const [l, d] = await Promise.all([
      sb.from("leads").select(LEAD_SELECT).eq("company_id", companyId).or(`status.in.(new,contacted),created_at.gte.${since}`).order("created_at", { ascending: false }).limit(1500),
      sb.from("sales_docs").select(PIPE_QUOTE_SELECT).eq("company_id", companyId).eq("kind", "quote").or(`status.in.(draft,sent,viewed),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(2000),
    ]);
    if (!l.error) setLeads((l.data ?? []) as Lead[]);
    if (!d.error) setQuotes((d.data ?? []) as PipeQuote[]);
  }, [sb, companyId]);
  useEffect(() => {
    let tm: ReturnType<typeof setTimeout>;
    const later = () => { clearTimeout(tm); tm = setTimeout(reload, 500); };
    const off = onLive(["leads", "sales_docs"], later);
    const onFocus = () => later();
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(tm); off(); window.removeEventListener("focus", onFocus); };
  }, [sb, companyId, reload]);

  // ---------- Tarjetas, filtro y totales ----------
  const cards = useMemo(() => buildCards(leads, quotes, settings), [leads, quotes, settings]);
  const cutoff = useMemo(() => {
    if (period === "year") return new Date(new Date().getFullYear(), 0, 1).getTime();
    return Date.now() - Number(period) * 86400000;
  }, [period]);
  const inPeriod = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return cards.filter((c) => {
      if ((c.stage === "won" || c.stage === "lost") && c.closedAt && new Date(c.closedAt).getTime() < cutoff) return false;
      return words.every((w) => [c.name, c.title, c.lead?.phone, c.lead?.email, c.quote?.number].join(" ").toLowerCase().includes(w));
    });
  }, [cards, q, cutoff]);
  const visible = useMemo(() => (src ? inPeriod.filter((c) => (c.source ?? NO_SOURCE) === src) : inPeriod), [inPeriod, src]);
  // De dónde vienen: cuántos llegaron de cada lugar, cuántos se ganaron, se perdieron o siguen abiertos
  const sources = useMemo(() => {
    const m = new Map<string, SourceRow>();
    inPeriod.forEach((c) => {
      const k = c.source ?? NO_SOURCE, r = m.get(k) ?? { k, n: 0, open: 0, won: 0, lost: 0, money: 0 };
      r.n++; if (c.stage === "won") { r.won++; r.money += c.value; } else if (c.stage === "lost") r.lost++; else r.open++;
      m.set(k, r);
    });
    return Array.from(m.values()).sort((a, b) => b.n - a.n);
  }, [inPeriod]);
  const byStage = useMemo(() => {
    const m = Object.fromEntries(STAGES.map((s) => [s, [] as Card[]])) as Record<Stage, Card[]>;
    visible.forEach((c) => m[c.stage].push(c));
    // Abiertas: lo más viejo arriba (lo que más urge). Cerradas: lo más reciente arriba.
    STAGES.forEach((s) => m[s].sort((a, b) => (OPEN_STAGES.includes(s) ? +new Date(a.since) - +new Date(b.since) : +new Date(b.closedAt ?? b.since) - +new Date(a.closedAt ?? a.since))));
    return m;
  }, [visible]);
  const sum = (s: Stage) => byStage[s].reduce((a, c) => a + c.value, 0);
  const openValue = OPEN_STAGES.reduce((a, s) => a + sum(s), 0);
  const openCount = OPEN_STAGES.reduce((a, s) => a + byStage[s].length, 0);
  const wonN = byStage.won.length, lostN = byStage.lost.length;
  const rate = wonN + lostN ? Math.round((wonN / (wonN + lostN)) * 100) : null;
  const pending = byStage.followup.filter((c) => !c.tags.includes("fu1") && !c.tags.includes("fu2") && !c.tags.includes("fu3")).length;

  // ---------- Movimientos ----------
  async function move(c: Card, to: Stage) {
    const a = dropAction(c, to);
    if (!a) { say(t("cantMove", { to: t(`st.${to}` as never) })); return; }
    const now = new Date().toISOString();
    if (a.kind === "open") {
      if (a.what === "leadQuote") {
        setBusy(c.key);
        const r = await convert(c.lead!, "quote");
        setBusy("");
        if (r.href) router.push(r.href); else say(r.error ?? t("eSave"));
        return;
      }
      if (a.what === "quoteSend") { router.push(`/dashboard/quotes/${c.id}`); return; }
      if (a.what === "leadLost") { setLost(c); return; }
      setLead(c.lead!); // leadJob: se convierte desde la ventana del lead
      return;
    }
    setBusy(c.key);
    let error: string | null = null;
    if (a.what === "leadContacted" || a.what === "leadNew" || a.what === "leadReopen") {
      const patch = a.what === "leadContacted" ? { status: "contacted", contacted_at: now } : a.what === "leadNew" ? { status: "new", contacted_at: null } : { status: "new", discarded_at: null, discard_reason: null };
      setLeads((ls) => ls.map((l) => (l.id === c.id ? ({ ...l, ...patch } as Lead) : l)));
      error = (await sb.from("leads").update(patch).eq("id", c.id)).error?.message ?? null;
    } else if (a.what === "quoteFollow" || a.what === "quoteUnfollow") {
      const on = a.what === "quoteFollow";
      setQuotes((qs) => qs.map((x) => (x.id === c.id ? { ...x, pipeline_followup: on } : x)));
      error = (await sb.from("sales_docs").update({ pipeline_followup: on }).eq("id", c.id)).error?.message ?? null;
      if (!error) await logActivity(companyId, "quote", c.id, on ? "Moved to Follow-up in the sales pipeline" : "Moved back to Quote sent in the sales pipeline", actor);
    } else if (a.what === "quoteReopen") {
      const patch = { status: c.quote!.viewed_at ? "viewed" : "sent", declined_at: null, lost_reason: null };
      setQuotes((qs) => qs.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
      error = (await sb.from("sales_docs").update({ ...patch, updated_at: now }).eq("id", c.id)).error?.message ?? null;
      if (!error) await logActivity(companyId, "quote", c.id, "Reopened from the sales pipeline", actor);
    } else if (a.what === "quoteWon") {
      setBusy("");
      const ok = await askConfirm({ title: t("wonAsk", { n: c.quote!.number }), message: t("wonAskText"), confirmLabel: t("wonYes"), tone: "green" });
      if (!ok) return;
      setBusy(c.key);
      const patch = { status: "accepted", accepted_at: now, declined_at: null, lost_reason: null, pipeline_followup: false };
      setQuotes((qs) => qs.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
      error = (await sb.from("sales_docs").update({ ...patch, updated_at: now }).eq("id", c.id)).error?.message ?? null;
      if (!error) { await logActivity(companyId, "quote", c.id, "Marked as accepted from the sales pipeline", actor); say(t("wonDone")); }
    } else if (a.what === "quoteLost") {
      setBusy(""); setLost(c); return;
    }
    setBusy("");
    if (error) { say(t("eSave")); reload(); }
  }

  async function markLost(c: Card, reason: string, note: string) {
    const label = reason === "other" && note.trim() ? note.trim() : t(`why.${reason}` as never) + (note.trim() ? ` · ${note.trim()}` : "");
    const now = new Date().toISOString();
    setBusy(c.key);
    let ok = false;
    if (c.kind === "lead") {
      const r = await fetch("/api/leads/discard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead: c.id, reason: label.slice(0, 200) }) }).then((x) => x.json()).catch(() => null);
      ok = Boolean(r?.ok);
      if (ok) setLeads((ls) => ls.map((l) => (l.id === c.id ? { ...l, status: "discarded", discarded_at: now, discard_reason: label } : l)));
    } else {
      const patch = { status: "declined", declined_at: now, lost_reason: label.slice(0, 300), pipeline_followup: false };
      const { error } = await sb.from("sales_docs").update({ ...patch, updated_at: now }).eq("id", c.id);
      ok = !error;
      if (ok) {
        setQuotes((qs) => qs.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
        await logActivity(companyId, "quote", c.id, "Marked as lost from the sales pipeline", actor, label);
      }
    }
    setBusy(""); setLost(null);
    if (!ok) say(t("eSave"));
  }

  function openCard(c: Card) {
    if (c.kind === "quote") router.push(`/dashboard/quotes/${c.id}`);
    else setLead(c.lead!);
  }

  // ---------- Celular: pestañas que se deslizan ----------
  const ti = STAGES.indexOf(tab);
  const swipe = useSwipe(() => ti > 0 && setTab(STAGES[ti - 1]), () => ti < STAGES.length - 1 && setTab(STAGES[ti + 1]));
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { chipsRef.current?.querySelector<HTMLElement>(`[data-st="${tab}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }, [tab]);

  const fuOn = settings.followup_on === true;

  return (
    <div className="px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="group flex items-center gap-3">
          <PipelineArt size={44} />
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{t("title")}</h1>
            <p className="text-[13px] text-slate-500">{t("intro")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canSetup && (
            <button type="button" onClick={() => setShowSettings(true)} className="group inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] font-semibold text-slate-700 transition-colors hover:border-[#0f766e] hover:text-[#0f766e]">
              <svg viewBox="0 0 24 24" className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4" /></svg>
              {t("followSettings")}
            </button>
          )}
          <Link prefetch={false} href="/dashboard/quotes/new" className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d]">
            <span className="text-[17px] leading-none">+</span>{t("newQuote")}
          </Link>
        </div>
      </div>

      {/* Resumen (todo se puede tocar) */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Kpi label={t("kOpen")} value={money(openValue)} sub={t("kOpenSub", { n: openCount })} onClick={() => setTab("sent")} />
        <Kpi label={t("kWon")} value={money(sum("won"))} sub={t("kWonSub", { n: wonN })} tone="text-[#15803d]" onClick={() => setTab("won")} />
        <Kpi label={t("kRate")} value={rate === null ? "—" : `${rate}%`} sub={t("kRateSub", { w: wonN, l: lostN })} onClick={() => setTab("lost")} />
        <Kpi label={t("kFollow")} value={String(byStage.followup.length)} sub={fuOn ? t("kFollowAuto") : pending ? t("kFollowManual") : t("kFollowNone")} tone={byStage.followup.length ? "text-[#b45309]" : undefined}
          onClick={() => (canSetup && !fuOn ? setShowSettings(true) : setTab("followup"))} />
      </div>

      {sources.length > 0 && <Sources rows={sources} value={src} onPick={(k) => setSrc(src === k ? null : k)} />}

      {/* Filtros */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:w-72" />
        <div className="flex items-center gap-2 text-[13px] text-slate-500">
          <span className="whitespace-nowrap">{t("closedIn")}</span>
          <div className="w-40"><SelectMenu value={period} onChange={(v) => setPeriod(v as Period)} options={PERIODS.map((p) => ({ value: p, label: t(`per.${p}` as never) }))} /></div>
        </div>
        {!fuOn && canSetup && (
          <button type="button" onClick={() => setShowSettings(true)} className="ml-auto hidden items-center gap-1.5 rounded-full bg-[#fffaf0] px-3 py-1.5 text-[12.5px] font-semibold text-[#b45309] ring-1 ring-[#fde68a] transition-colors hover:bg-[#fef3c7] lg:inline-flex">
            {t("turnOnHint")}
          </button>
        )}
      </div>

      {/* Celular: pestañas por etapa */}
      <div ref={chipsRef} className="-mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:hidden" data-noswipe>
        {STAGES.map((s) => (
          <button key={s} type="button" data-st={s} onClick={() => setTab(s)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${tab === s ? "bg-[#0f766e] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            <span className="h-2 w-2 rounded-full" style={{ background: tab === s ? "#fff" : COLOR[s].dot }} />
            {t(`st.${s}` as never)}
            <span className={`rounded-full px-1.5 text-[11.5px] ${tab === s ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{byStage[s].length}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 lg:hidden" {...swipe}>
        <div className="mb-2 flex items-center justify-between px-0.5 text-[12.5px] text-slate-500">
          <span>{t(`hint.${tab}` as never)}</span>
          {sum(tab) > 0 && <span className={`font-semibold ${COLOR[tab].text}`}>{money(sum(tab))}</span>}
        </div>
        <div className="space-y-2">
          {byStage[tab].length === 0 ? <Empty stage={tab} /> : byStage[tab].map((c) => (
            <CardView key={c.key} c={c} ago={ago} busy={busy === c.key} onOpen={() => openCard(c)} onMove={() => setMoveFor(c)} />
          ))}
        </div>
      </div>

      {/* Computadora: tablero con columnas */}
      <div className="mt-4 hidden overflow-x-auto pb-2 lg:block">
        <div className="grid min-w-[1180px] grid-cols-6 gap-3">
          {STAGES.map((s) => (
            <div key={s}
              onDragOver={(e) => { if (dragKey) { e.preventDefault(); if (over !== s) setOver(s); } }}
              onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); const c = cards.find((x) => x.key === dragKey); setOver(null); setDragKey(null); if (c && c.stage !== s) move(c, s); }}
              className={`flex min-h-[420px] flex-col rounded-2xl border p-2 transition-colors ${over === s ? "border-[#14a39a] bg-[#f0fbf8]" : "border-slate-200 bg-[#f8fafb]"}`}>
              <div className="px-1.5 pb-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[s].dot }} />
                  <span className="truncate text-[13.5px] font-semibold text-[#0b1f3a]">{t(`st.${s}` as never)}</span>
                  <span className="ml-auto rounded-full bg-white px-2 text-[12px] font-semibold text-slate-500 ring-1 ring-slate-200">{byStage[s].length}</span>
                </div>
                <div className={`mt-0.5 text-[12.5px] font-semibold ${sum(s) ? COLOR[s].text : "text-slate-400"}`}>{s === "new" ? t("noPriceYet") : money(sum(s))}</div>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto pr-0.5" style={{ maxHeight: "calc(100vh - 330px)" }}>
                {byStage[s].length === 0 ? <Empty stage={s} small /> : byStage[s].map((c) => (
                  <CardView key={c.key} c={c} ago={ago} busy={busy === c.key} dragging={dragKey === c.key}
                    onDragStart={() => setDragKey(c.key)} onDragEnd={() => { setDragKey(null); setOver(null); }}
                    onOpen={() => openCard(c)} onMove={() => setMoveFor(c)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {lead && <LeadPanel lead={leads.find((l) => l.id === lead.id) ?? lead} onClose={() => setLead(null)} onChanged={(l) => setLeads((ls) => ls.map((x) => (x.id === l.id ? l : x)))} />}
      {moveFor && <MoveMenu c={moveFor} onClose={() => setMoveFor(null)} onPick={(s) => { const c = moveFor; setMoveFor(null); move(c, s); }} />}
      {lost && <LostDialog c={lost} busy={busy === lost.key} onClose={() => setLost(null)} onSave={(r, n) => markLost(lost, r, n)} />}
      {showSettings && <PipelineSettings companyId={companyId} settings={settings} onClose={() => setShowSettings(false)} onSaved={(s) => { setSettings(s); setShowSettings(false); say(t("saved")); }} />}
      {toast && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-x-0 bottom-24 z-[80] flex justify-center px-4 lg:bottom-8"><div className="rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg">{toast}</div></div>, document.body)}
      <span className="sr-only">{tc("loading")}</span>
    </div>
  );
}

// ---------- Paso F.1 · ¿De dónde vienen? ----------
const NO_SOURCE = "none";
type SourceRow = { k: string; n: number; open: number; won: number; lost: number; money: number };
function Sources({ rows, value, onPick }: { rows: SourceRow[]; value: string | null; onPick: (k: string) => void }) {
  const t = useTranslations("pipeline");
  const key = (dot: string, text: string) => <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: dot }} />{text}</span>;
  return (
    <section className="mt-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 lg:px-4">
      <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="mr-auto text-[14.5px] font-semibold text-[#0b1f3a]">{t("srcTitle")}</h2>
        <div className="flex gap-3 text-[12px] text-slate-500">{key(COLOR.won.dot, t("st.won" as never))}{key("#3b82f6", t("srcOpen"))}{key("#cbd5e1", t("st.lost" as never))}</div>
      </div>
      <ul className="grid gap-x-6 lg:grid-cols-2">
        {rows.map((r) => {
          const closed = r.won + r.lost, on = value === r.k;
          return (
            <li key={r.k}>
              <button type="button" onClick={() => onPick(r.k)} aria-pressed={on} className={`-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2 text-left transition-colors ${on ? "bg-[#eef2f6]" : "hover:bg-slate-50"} ${value && !on ? "opacity-50" : ""}`}>
                <span className="min-w-0 truncate">{r.k === NO_SOURCE ? <span className="text-[12.5px] font-medium text-slate-600">{t("srcNone")}</span> : <SourceBadge source={r.k} />}</span>
                <span className="whitespace-nowrap text-[12.5px] tabular-nums text-slate-600">{t("srcCount", { n: r.n })} · <b className="font-semibold text-[#15803d]">{t("srcWon", { n: r.won })}</b>{r.lost > 0 ? ` · ${t("srcLost", { n: r.lost })}` : ""}</span>
                <span className="flex h-2 gap-px overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  {r.won > 0 && <span style={{ flex: r.won, background: COLOR.won.dot }} />}{r.open > 0 && <span style={{ flex: r.open, background: "#3b82f6" }} />}{r.lost > 0 && <span style={{ flex: r.lost, background: "#cbd5e1" }} />}
                </span>
                <span className="whitespace-nowrap text-right text-[12.5px] font-semibold tabular-nums text-[#0b1f3a]">{closed ? t("srcRate", { n: Math.round((r.won / closed) * 100) }) : t("srcNoClosed")}{r.money > 0 ? ` · ${money(r.money)}` : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {value && <button type="button" onClick={() => onPick(value)} className="mt-1 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{t("srcAll")}</button>}
    </section>
  );
}

// ---------- Piezas ----------
function Kpi({ label, value, sub, tone, onClick }: { label: string; value: string; sub: string; tone?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#bfe7de] hover:shadow-sm">
      <div className="truncate text-[12px] font-medium text-slate-500">{label}</div>
      <div className={`mt-0.5 truncate text-[17px] font-semibold ${tone ?? "text-[#0b1f3a]"}`}>{value}</div>
      <div className="truncate text-[11.5px] text-slate-400">{sub}</div>
    </button>
  );
}

function Empty({ stage, small }: { stage: Stage; small?: boolean }) {
  const t = useTranslations("pipeline");
  return <div className={`rounded-xl border border-dashed border-slate-200 bg-white/60 px-3 text-center text-[12.5px] text-slate-400 ${small ? "py-6" : "py-10"}`}>{t(`empty.${stage}` as never)}</div>;
}

function CardView({ c, ago, busy, dragging, onDragStart, onDragEnd, onOpen, onMove }: {
  c: Card; ago: (iso: string) => string; busy: boolean; dragging?: boolean;
  onDragStart?: () => void; onDragEnd?: () => void; onOpen: () => void; onMove: () => void;
}) {
  const t = useTranslations("pipeline");
  const col = COLOR[c.stage];
  return (
    <div draggable={Boolean(onDragStart)} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.key); onDragStart?.(); }} onDragEnd={onDragEnd}
      className={`group relative rounded-xl border border-l-[3px] border-slate-200 ${col.stripe} bg-white transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_6px_16px_-8px_rgba(11,31,58,0.25)] ${dragging ? "opacity-40" : ""} ${busy ? "pointer-events-none opacity-60" : ""} ${onDragStart ? "lg:cursor-grab lg:active:cursor-grabbing" : ""}`}>
      <button type="button" onClick={onOpen} className="block w-full px-3 pb-2 pt-2.5 text-left">
        <div className="flex items-start gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold text-[#0b1f3a]">{c.name}</span>
            {c.title && <span className="block truncate text-[12px] text-slate-500">{c.title}</span>}
          </span>
          {c.value > 0 && <span className="shrink-0 text-[13px] font-semibold text-[#0b1f3a]">{money(c.value)}</span>}
        </div>
        {(c.tags.length > 0 || c.reason) && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {c.tags.map((g) => <span key={g} className={`rounded-full px-2 py-px text-[11px] font-semibold ${g === "noEmail" || g === "expired" ? "bg-red-50 text-red-600" : g === "viewed" ? "bg-[#eef2ff] text-[#4338ca]" : g.startsWith("fu") || g === "manual" ? "bg-[#fffaf0] text-[#b45309]" : "bg-slate-100 text-slate-500"}`}>{t(`tag.${g}` as never)}</span>)}
            {c.reason && <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-px text-[11px] font-medium text-slate-500">{c.reason === "expired" ? t("tag.expired") : c.reason}</span>}
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11.5px] text-slate-400">
          {c.source ? <span className="shrink-0 [&_span]:!text-[11.5px]"><SourceBadge source={c.source} /></span> : <span>{c.kind === "quote" ? t("kindQuote") : t("kindLead")}</span>}
          <span className="shrink-0">{ago(c.since)}</span>
        </div>
      </button>
      <button type="button" onClick={onMove} aria-label={t("moveTo")}
        className="absolute bottom-1.5 right-1.5 hidden h-7 items-center gap-1 rounded-lg bg-white px-2 text-[11.5px] font-semibold text-[#0f766e] ring-1 ring-[#bfe7de] group-hover:lg:inline-flex max-lg:static max-lg:mx-3 max-lg:mb-2.5 max-lg:inline-flex">
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10h11M11 6l4 4-4 4" /></svg>{t("moveTo")}
      </button>
    </div>
  );
}

function Floating({ children, onClose, width = "max-w-[380px]" }: { children: React.ReactNode; onClose: () => void; width?: string }) {
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0b1f3a]/35 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`w-full ${width} rounded-2xl bg-white shadow-2xl`}>{children}</div>
    </div>, document.body);
}

function MoveMenu({ c, onClose, onPick }: { c: Card; onClose: () => void; onPick: (s: Stage) => void }) {
  const t = useTranslations("pipeline");
  return (
    <Floating onClose={onClose} width="max-w-[340px]">
      <div className="border-b border-slate-100 px-4 py-3">
        <div className="text-[14.5px] font-semibold text-[#0b1f3a]">{t("moveTo")}</div>
        <div className="truncate text-[12.5px] text-slate-500">{c.name}{c.title ? ` · ${c.title}` : ""}</div>
      </div>
      <div className="p-2">
        {STAGES.filter((s) => s !== c.stage).map((s) => {
          const a = dropAction(c, s);
          return (
            <button key={s} type="button" disabled={!a} onClick={() => onPick(s)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14px] transition-colors enabled:hover:bg-[#f3fbf8] disabled:opacity-35">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR[s].dot }} />
              <span className="flex-1 font-medium text-[#0b1f3a]">{t(`st.${s}` as never)}</span>
              {a && <span className="text-[11.5px] text-slate-400">{t(`act.${a.what}` as never)}</span>}
            </button>
          );
        })}
      </div>
    </Floating>
  );
}

function LostDialog({ c, busy, onClose, onSave }: { c: Card; busy: boolean; onClose: () => void; onSave: (reason: string, note: string) => void }) {
  const t = useTranslations("pipeline");
  const tc = useTranslations("common");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  return (
    <Floating onClose={onClose}>
      <div className="px-5 pb-2 pt-4">
        <div className="text-[15.5px] font-semibold text-[#0b1f3a]">{t("lostTitle")}</div>
        <div className="truncate text-[12.5px] text-slate-500">{c.name}{c.title ? ` · ${c.title}` : ""}</div>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 px-5 py-2">
        {LOST_REASONS.map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-2 py-1 text-[13.5px] text-slate-700">
            <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${reason === r ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300 bg-white"}`}>
              {reason === r && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
            </span>
            <input type="radio" name="lost" className="sr-only" checked={reason === r} onChange={() => setReason(r)} />
            {t(`why.${r}` as never)}
          </label>
        ))}
      </div>
      <div className="px-5 pb-1">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t("lostNote")}
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />
        {c.kind === "quote" && <p className="mt-2 text-[12px] text-slate-500">{t("lostQuoteHint")}</p>}
      </div>
      <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
        <button type="button" onClick={onClose} className="h-10 rounded-xl px-4 text-[14px] font-semibold text-slate-600 hover:bg-slate-100">{tc("cancel")}</button>
        <button type="button" disabled={!reason || busy || (reason === "other" && !note.trim())} onClick={() => onSave(reason, note)}
          className="h-10 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-40">{busy ? tc("loading") : t("lostSave")}</button>
      </div>
    </Floating>
  );
}

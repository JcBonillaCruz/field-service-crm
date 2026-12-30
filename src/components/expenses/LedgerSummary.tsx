"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import type { Entry } from "@/components/expenses/ExpensesWorkspace";

// =====================================================================
// Paso 10l · Resumen de Entradas de dinero y Gastos (celular y computadora).
//   Izquierda: el total del periodo y barras delgadas por día (o por semana / mes si el periodo es largo).
//   Derecha: un mini reporte en frases: el día con más movimiento, el mayor registro, la categoría principal
//   y el promedio. Colores suaves (sin brillos): verde para lo que entra, rojo para lo que sale.
// =====================================================================
type Kind = "income" | "expense";
const TONE: Record<Kind, { main: string; soft: string; text: string; bg: string }> = {
  income: { main: "#059669", soft: "#c9efdc", text: "text-[#047857]", bg: "bg-[#ecfdf5]" },
  expense: { main: "#e11d48", soft: "#fbd3db", text: "text-[#be123c]", bg: "bg-[#fff1f3]" },
};
const PALETTE: Record<Kind, string[]> = {
  income: ["#059669", "#0d9488", "#2563eb", "#7c3aed", "#ca8a04", "#64748b"],
  expense: ["#e11d48", "#ea580c", "#d97706", "#7c3aed", "#2563eb", "#64748b"],
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T12:00:00Z`);

export default function LedgerSummary({ kind, rows, range, total, onMonth, onYear }: { onMonth?: (ym: string) => void; onYear?: () => void; kind: Kind; rows: Entry[]; range: { from: string; to: string; label: string }; total: number }) {
  const t = useTranslations("ledgerSummary");
  const fx = useFinTx();
  const tone = TONE[kind];
  const sign = kind === "expense" ? "-" : "";
  const [hover, setHover] = useState<number | null>(null);
  const day = (s: string, o: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) => utc(s).toLocaleDateString(fx.tag, { timeZone: "UTC", ...o });

  // Cubetas: días si el periodo es corto; semanas hasta ~4 meses; si no, meses
  const buckets = useMemo(() => {
    const a = utc(range.from), b = utc(range.to > iso(new Date()) ? iso(new Date()) : range.to);
    const days = Math.max(1, Math.round((b.getTime() - a.getTime()) / 864e5) + 1);
    // Paso F.5: un año completo se ve siempre de enero a diciembre, aunque apenas vaya empezando
    const fullYear = range.from.endsWith("-01-01") && range.to === `${range.from.slice(0, 4)}-12-31`;
    const last = fullYear ? utc(range.to) : b;
    const mode: "day" | "week" | "month" = fullYear ? "month" : days <= 45 ? "day" : days <= 130 ? "week" : "month";
    const out: { key: string; from: string; to: string; total: number; n: number }[] = [];
    const cur = new Date(a);
    while (cur <= last && out.length < 400) {
      const from = iso(cur);
      if (mode === "day") cur.setUTCDate(cur.getUTCDate() + 1);
      else if (mode === "week") cur.setUTCDate(cur.getUTCDate() + 7);
      else cur.setUTCMonth(cur.getUTCMonth() + 1, 1);
      const end = new Date(cur); end.setUTCDate(end.getUTCDate() - 1);
      out.push({ key: from, from, to: iso(end), total: 0, n: 0 });
    }
    for (const r of rows) { const x = out.find((o) => r.date >= o.from && r.date <= o.to); if (x) { x.total += Number(r.amount); x.n++; } }
    return { mode, list: out, days };
  }, [rows, range.from, range.to]);
  const max = Math.max(1, ...buckets.list.map((x) => x.total));
  const cats = useMemo(() => { const m = new Map<string, number>(); rows.forEach((r) => m.set(r.category, (m.get(r.category) ?? 0) + Number(r.amount))); return Array.from(m.entries()).sort((a, b) => b[1] - a[1]); }, [rows]);

  // Mini reporte
  const facts = useMemo(() => {
    const byDay = new Map<string, number>();
    const byCat = new Map<string, number>();
    let top: Entry | null = null;
    for (const r of rows) {
      byDay.set(r.date, (byDay.get(r.date) ?? 0) + Number(r.amount));
      byCat.set(r.category, (byCat.get(r.category) ?? 0) + Number(r.amount));
      if (!top || Number(r.amount) > Number(top.amount)) top = r;
    }
    const bestDay = Array.from(byDay.entries()).sort((a, b) => b[1] - a[1])[0] ?? null;
    const bestCat = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])[0] ?? null;
    return { bestDay, bestCat, top: top as Entry | null, activeDays: byDay.size, perDay: total / Math.max(1, buckets.days) };
  }, [rows, total, buckets.days]);

  const label = (x: { from: string; to: string }) => buckets.mode === "day" ? day(x.from)
    : buckets.mode === "week" ? `${day(x.from, { month: "short", day: "numeric" })} – ${day(x.to, { month: "short", day: "numeric" })}`
    : day(x.from, { month: "long", year: "numeric" });
  const h = hover != null ? buckets.list[hover] : null;
  const every = Math.ceil(buckets.list.length / 8);

  return (
    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
      {/* Total + barras delgadas */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-slate-500">{t(kind === "income" ? "inTitle" : "outTitle")} · {range.label}</p>
            <p className={`mt-0.5 text-[30px] font-bold leading-none tabular-nums ${tone.text}`}>{sign}{fx.money(total)}</p>
            <p className="mt-1 text-[12.5px] text-slate-500">
              {/* Celular: el detalle de la barra sale en este renglón (si apareciera un cuadro, la gráfica se mueve y se pierde el toque) */}
              {h && <span className="sm:hidden"><span className="capitalize">{label(h)}</span> · <b className={`tabular-nums ${tone.text}`}>{sign}{fx.money(h.total)}</b></span>}
              <span className={h ? "hidden sm:inline" : ""}>{t("records", { n: rows.length })}</span>
            </p>
          </div>
          <div className={`hidden min-h-[44px] shrink-0 rounded-xl sm:block px-3 py-2 text-right transition-opacity ${h ? `${tone.bg} opacity-100` : "opacity-0"}`} aria-live="polite">
            {h && <><p className="text-[11.5px] font-medium capitalize text-slate-500">{label(h)}</p><p className={`text-[15px] font-bold tabular-nums ${tone.text}`}>{sign}{fx.money(h.total)} <span className="text-[11.5px] font-normal text-slate-500">· {t("records", { n: h.n })}</span></p></>}
          </div>
        </div>
        <div className="mt-4 flex h-24 items-end gap-[3px] border-b border-slate-200" onMouseLeave={() => setHover(null)}>
          {buckets.list.map((x, i) => (
            <button key={x.key} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => (buckets.mode === "month" && onMonth ? onMonth(x.from.slice(0, 7)) : setHover(i))} aria-label={`${label(x)}: ${fx.money(x.total)}`}
              className="flex h-full flex-1 items-end justify-center rounded-t-md hover:bg-slate-50">
              <span className="w-full max-w-[10px] origin-bottom rounded-full animate-[bp-bar-up_0.8s_cubic-bezier(.2,.8,.2,1)_both] transition-colors"
                style={{ height: x.total ? `${Math.max(6, (x.total / max) * 100)}%` : "3px", background: x.total ? (hover === i || (buckets.mode === "day" ? facts.bestDay && x.from <= facts.bestDay[0] && x.to >= facts.bestDay[0] : x.total === max) ? tone.main : tone.soft) : "#e2e8f0", animationDelay: `${Math.min(i, 40) * 15}ms` }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex gap-[3px] text-[10px] text-slate-400">
          {buckets.list.map((x, i) => <span key={x.key} className="flex w-0 flex-1 justify-center whitespace-nowrap">{(buckets.list.length === 12 || i % every === 0) ? (buckets.mode === "month" ? day(x.from, { month: "short" }) : day(x.from, { day: "numeric" })) : ""}</span>)}
        </div>
        {buckets.mode === "month" && onMonth && <p className="mt-2 text-[12px] text-slate-500">{t("tapMonth")}</p>}
        {onYear && <button type="button" onClick={onYear} className="mt-2 text-[12.5px] font-semibold text-[#0f766e] hover:underline">← {t("allYear", { y: range.from.slice(0, 4) })}</button>}
      </section>

      {/* Mini reporte en frases */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-500">{t("insights")}</p>
        {!rows.length ? <p className="mt-3 text-[13.5px] text-slate-500">{t("empty")}</p> : (
          <ul className="mt-3 space-y-3">
            {facts.bestDay && (
              <li className="flex items-start gap-3">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.bg}`} style={{ color: tone.main }}>
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" /></svg>
                </span>
                <span className="min-w-0 text-[13.5px] leading-snug text-slate-700">{t(kind === "income" ? "bestDayIn" : "bestDayOut", { d: day(facts.bestDay[0], { weekday: "long", month: "short", day: "numeric" }) })} <b className={`tabular-nums ${tone.text}`}>{sign}{fx.money(facts.bestDay[1])}</b></span>
              </li>
            )}
            {facts.top && (
              <li className="flex items-start gap-3">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.bg}`} style={{ color: tone.main }}>
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" /></svg>
                </span>
                <span className="min-w-0 text-[13.5px] leading-snug text-slate-700">{t(kind === "income" ? "topIn" : "topOut")} <b className="tabular-nums text-[#0b1f3a]">{fx.money(facts.top.amount)}</b> · {fx.cat(facts.top.category)}{facts.top.party ? ` · ${facts.top.party}` : ""}</span>
              </li>
            )}
            {facts.bestCat && (
              <li className="flex items-start gap-3">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.bg}`} style={{ color: tone.main }}>
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a9 9 0 1 0 9 9h-9z" /><path d="M14 3.3A9 9 0 0 1 20.7 10H14z" /></svg>
                </span>
                <span className="min-w-0 text-[13.5px] leading-snug text-slate-700">{t("bestCat", { c: fx.cat(facts.bestCat[0]), p: total > 0 ? Math.round((facts.bestCat[1] / total) * 100) : 0 })}</span>
              </li>
            )}
            <li className="flex items-start gap-3">
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.bg}`} style={{ color: tone.main }}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19h16M7 15l3-3 3 2 5-6" /></svg>
              </span>
              <span className="min-w-0 text-[13.5px] leading-snug text-slate-700">{t("perDay", { v: fx.money(facts.perDay), n: facts.activeDays })}</span>
            </li>
          </ul>
        )}
      </section>

      {/* Por categoría: dona animada */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 md:col-span-2 xl:col-span-1 lg:p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-500">{t("byCat")}</p>
        {!cats.length ? <p className="mt-3 text-[13.5px] text-slate-500">{t("empty")}</p> : (
          <div className="mt-3 flex items-center gap-4">
            <span className="relative shrink-0">
              <svg viewBox="0 0 36 36" className="h-28 w-28 -rotate-90" aria-hidden="true">
                <circle cx="18" cy="18" r="14" fill="none" stroke="#eef2f6" strokeWidth="5" />
                {(() => { const C = 2 * Math.PI * 14; let off = 0; return cats.map(([name, v], i) => { const len = (v / (total || 1)) * C; const el = <circle key={name} cx="18" cy="18" r="14" fill="none" stroke={PALETTE[kind][i % PALETTE[kind].length]} strokeWidth="5" strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} className="transition-all duration-1000" style={{ animation: `bp-fade .6s ${i * 120}ms both` }} />; off += len; return el; }); })()}
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center leading-none"><b className="text-[15px] text-[#0b1f3a]">{cats.length}</b><span className="mt-0.5 text-[10px] text-slate-500">{t("cats")}</span></span>
            </span>
            <ul className="min-w-0 flex-1 space-y-2">
              {cats.slice(0, 5).map(([name, v], i) => (
                <li key={name} className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-slate-700"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETTE[kind][i % PALETTE[kind].length] }} /><span className="truncate">{fx.cat(name)}</span></span>
                  <span className="shrink-0 tabular-nums"><span className="text-slate-400">{Math.round((v / (total || 1)) * 100)}%</span> <b className="text-[#0b1f3a]">{fx.money(v)}</b></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

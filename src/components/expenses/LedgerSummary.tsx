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
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T12:00:00Z`);

export default function LedgerSummary({ kind, rows, range, total }: { kind: Kind; rows: Entry[]; range: { from: string; to: string; label: string }; total: number }) {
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
    const mode: "day" | "week" | "month" = days <= 45 ? "day" : days <= 130 ? "week" : "month";
    const out: { key: string; from: string; to: string; total: number; n: number }[] = [];
    const cur = new Date(a);
    while (cur <= b && out.length < 400) {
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
    <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      {/* Total + barras delgadas */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12.5px] font-medium text-slate-500">{t(kind === "income" ? "inTitle" : "outTitle")} · {range.label}</p>
            <p className={`mt-0.5 text-[30px] font-bold leading-none tabular-nums ${tone.text}`}>{sign}{fx.money(total)}</p>
            <p className="mt-1 text-[12.5px] text-slate-500">{t("records", { n: rows.length })}</p>
          </div>
          <div className={`min-h-[44px] rounded-xl px-3 py-2 text-right transition-opacity ${h ? `${tone.bg} opacity-100` : "opacity-0"}`} aria-live="polite">
            {h && <><p className="text-[11.5px] font-medium capitalize text-slate-500">{label(h)}</p><p className={`text-[15px] font-bold tabular-nums ${tone.text}`}>{sign}{fx.money(h.total)} <span className="text-[11.5px] font-normal text-slate-500">· {t("records", { n: h.n })}</span></p></>}
          </div>
        </div>
        <div className="mt-4 flex h-32 items-end gap-[3px] border-b border-slate-200" onMouseLeave={() => setHover(null)}>
          {buckets.list.map((x, i) => (
            <button key={x.key} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)} aria-label={`${label(x)}: ${fx.money(x.total)}`}
              className="flex h-full flex-1 items-end justify-center rounded-t-md hover:bg-slate-50">
              <span className="w-full max-w-[10px] origin-bottom rounded-full animate-[bp-bar-up_0.8s_cubic-bezier(.2,.8,.2,1)_both] transition-colors"
                style={{ height: x.total ? `${Math.max(6, (x.total / max) * 100)}%` : "3px", background: x.total ? (hover === i || (facts.bestDay && x.from <= facts.bestDay[0] && x.to >= facts.bestDay[0]) ? tone.main : tone.soft) : "#e2e8f0", animationDelay: `${Math.min(i, 40) * 15}ms` }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex gap-[3px] text-[10px] text-slate-400">
          {buckets.list.map((x, i) => <span key={x.key} className="flex-1 truncate text-center">{i % every === 0 ? (buckets.mode === "month" ? day(x.from, { month: "short" }) : day(x.from, { day: "numeric" })) : ""}</span>)}
        </div>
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
    </div>
  );
}

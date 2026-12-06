"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

export type HistRow = { id: string; number: string; what: string; status: "paid" | "due" | "open" | "void" | "uncollectible" | string; date: string; amount: number; pdf: string | null; url: string | null };
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PAGE = 10;

// Paso 10.4b · Historial de pago: cada cobro de BrightPro con su factura (PDF), buscador y páginas
export default function HistoryTable({ rows }: { rows: HistRow[] }) {
  const t = useTranslations("billingPage");
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return s ? rows.filter((r) => `${r.number} ${r.what}`.toLowerCase().includes(s)) : rows; }, [rows, q]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice(page * PAGE, page * PAGE + PAGE);
  const d = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  const badge = (s: string) => s === "paid" ? "bg-[#e9f7f4] text-[#0f766e]" : s === "due" || s === "open" ? "bg-[#fff7ed] text-[#c2410c]" : "bg-[#f1f3f5] text-[#5b6675]";
  const Pdf = ({ r }: { r: HistRow }) => (r.pdf || r.url) ? (
    <a href={r.pdf || r.url!} target="_blank" rel="noreferrer" aria-label={t("downloadPdf", { n: r.number })}
      className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-[#dfe4e8] bg-white text-[#0b1f3a] hover:border-[#14a39a] hover:text-[#0f766e]">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
    </a>) : <span className="text-[12px] text-[#9aa3ad]">—</span>;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#e6e9ed] bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-[#eef1f4] p-4">
        <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-[#dfe4e8] px-3 sm:max-w-[320px]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#6b7583]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder={t("searchInvoice")} aria-label={t("searchInvoice")} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
        </label>
      </div>
      {list.length === 0 ? <p className="px-5 py-10 text-center text-[14px] text-[#5b6675]">{t("noInvoices")}</p> : <>
        {/* Computadora: tabla */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse">
            <thead><tr className="bg-[#fafbfc] text-left text-[11.5px] font-bold uppercase tracking-[0.05em] text-[#5b6675]">
              <th className="px-4 py-3">{t("colInvoice")}</th><th className="px-4 py-3">{t("colWhat")}</th><th className="px-4 py-3">{t("colStatus")}</th><th className="px-4 py-3">{t("colDate")}</th><th className="px-4 py-3 text-right">{t("colAmount")}</th><th className="px-4 py-3 text-right">PDF</th>
            </tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id} className="border-t border-[#f1f3f5] text-[14px]">
                <td className="px-4 py-3.5 font-bold">{r.number}</td><td className="px-4 py-3.5 text-[13.5px] text-[#5b6675]">{r.what}</td>
                <td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${badge(r.status)}`}>{t(`inv.${["paid", "due", "open", "void"].includes(r.status) ? r.status : "other"}`)}</span></td>
                <td className="px-4 py-3.5 text-[13.5px] text-[#5b6675]">{d(r.date)}</td><td className="px-4 py-3.5 text-right font-bold">{money(r.amount)}</td><td className="px-4 py-3.5 text-right"><Pdf r={r} /></td>
              </tr>))}</tbody>
          </table>
        </div>
        {/* Celular: lista */}
        <ul className="divide-y divide-[#f1f3f5] md:hidden">{shown.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1"><b className="block text-[14px]">{r.number}</b><span className="text-[12px] text-[#5b6675]">{d(r.date)} · {t(`inv.${["paid", "due", "open", "void"].includes(r.status) ? r.status : "other"}`)}</span></span>
            <b className="text-[14px]">{money(r.amount)}</b><Pdf r={r} />
          </li>))}</ul>
        <div className="flex items-center justify-between gap-3 border-t border-[#eef1f4] px-4 py-3 text-[13px] text-[#5b6675]">
          <span>{t("showing", { a: page * PAGE + 1, b: Math.min(list.length, page * PAGE + PAGE), n: list.length })}</span>
          <span className="flex items-center gap-1.5">
            <button type="button" aria-label={t("prev")} disabled={page === 0} onClick={() => setPage(page - 1)} className="h-9 w-9 rounded-lg border border-[#dfe4e8] disabled:opacity-40">‹</button>
            <span className="rounded-lg bg-[#e9f7f4] px-3 py-2 font-bold text-[#0f766e]">{page + 1} / {pages}</span>
            <button type="button" aria-label={t("next")} disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="h-9 w-9 rounded-lg border border-[#dfe4e8] disabled:opacity-40">›</button>
          </span>
        </div>
      </>}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";

// Paso 7.0 · "Para hoy": lo más urgente de todas las apps en una sola tarjeta, cada cosa con su botón.
// Sin IA: son reglas fijas (trabajos atrasados o sin asignar, por facturar, facturas vencidas,
// cotizaciones aceptadas, inventario agotado, planes con problema).
export type TodayItem = {
  id: string; level: "red" | "orange" | "teal" | "blue";
  kind: "late" | "unassigned" | "to_invoice" | "overdue" | "due_today" | "quote_accepted" | "out_of_stock" | "low_stock" | "plan" | "permit" | "pool_bad" | "pool_old";
  title: string; sub: string; href: string;
  jobId?: string; // Paso 7.2b: trabajo terminado → botón Facturar crea el borrador ahí mismo
};
const DOT: Record<TodayItem["level"], string> = { red: "bg-[#dc2626]", orange: "bg-[#e8713a]", teal: "bg-[#0f766e]", blue: "bg-[#2563eb]" };
const ICON: Record<TodayItem["kind"], string> = {
  late: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  unassigned: "M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6",
  to_invoice: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M9 14h6M9 17h4",
  overdue: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  due_today: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  quote_accepted: "M20 6 9 17l-5-5",
  out_of_stock: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  low_stock: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  plan: "M4 4h16v16H4zM8 2v4M16 2v4M4 10h16",
  permit: "M7 3h8l4 4v14H7zM15 3v4h4M10 14l2 2 3.5-4",
  pool_bad: "M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0M12 3a3 3 0 0 0-3 3v6",
  pool_old: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};
const TINT: Record<TodayItem["level"], string> = { red: "bg-[#fdecec] text-[#c03434]", orange: "bg-[#fdeee6] text-[#c25a26]", teal: "bg-[#e2f3ef] text-[#0f766e]", blue: "bg-[#e9f1fb] text-[#2f6db0]" };

export default function TodayCard({ items, loading, className = "" }: { items: TodayItem[]; loading: boolean; className?: string }) {
  const t = useTranslations("today");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  // Paso 7.2b: crea (o abre) el borrador de la factura del trabajo y lo abre para revisarlo y enviarlo
  async function invoice(i: TodayItem) {
    if (!i.jobId || busy) return;
    setBusy(i.id); setErr("");
    const { data, error } = await createClient().rpc("job_invoice_make", { p_job: i.jobId });
    const inv = (data as { invoice?: { id: string } | null } | null)?.invoice;
    if (error || !inv) { setBusy(""); setErr(t("invErr")); return; }
    window.location.assign(`/dashboard/invoices/${inv.id}`);
  }
  const order = { red: 0, orange: 1, teal: 2, blue: 3 } as const;
  const list = [...items].sort((a, b) => order[a.level] - order[b.level]);
  const shown = all ? list : list.slice(0, 6);
  const reds = items.filter((i) => i.level === "red").length;

  return (
    <section className={`overflow-hidden rounded-2xl border border-slate-200 bg-white ${className}`} aria-label={t("title")}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5 lg:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#e2f3ef] to-[#c7ece3] text-[#0f766e]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold leading-tight text-[#0b1f3a] lg:text-[18px]">{t("title")}</h2>
          <p className="text-[12.5px] text-slate-500">{loading ? t("loading") : items.length ? t("sub", { n: items.length, r: reds }) : t("allClear")}</p>
        </div>
      </div>
      {!loading && items.length === 0 && (
        <div className="flex items-center gap-3 px-5 py-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e2f3ef] text-[#0f766e]"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M20 6 9 17l-5-5" /></svg></span>
          <p className="text-[14px] text-slate-600">{t("nothing")}</p>
        </div>
      )}
      {shown.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {shown.map((i) => (
            <li key={i.id}>
              <Link prefetch={false} href={i.href} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#f7faf9] lg:px-5">
                <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TINT[i.level]}`}>
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[i.kind]} /></svg>
                  <span className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${DOT[i.level]}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{i.title}</span>
                  <span className="block truncate text-[12.5px] text-slate-500">{i.sub}</span>
                </span>
                {i.kind === "to_invoice" && i.jobId ? (
                  <button type="button" disabled={Boolean(busy)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void invoice(i); }}
                    className="shrink-0 whitespace-nowrap rounded-lg bg-[#e8713a] px-2.5 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#d4602b] disabled:opacity-60">
                    {busy === i.id ? t("invBusy") : t("act.to_invoice")}
                  </button>
                ) : (
                <span className="shrink-0 whitespace-nowrap rounded-lg bg-[#e9f7f4] px-2.5 py-1.5 text-[12.5px] font-semibold text-[#0f766e] transition-colors group-hover:bg-[#0f766e] group-hover:text-white">
                  {t(`act.${i.kind}`)}
                </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="border-t border-slate-100 px-5 py-2.5 text-[13px] font-medium text-[#be123c]">{err}</p>}
      {list.length > 6 && (
        <button type="button" onClick={() => setAll(!all)} className="w-full border-t border-slate-100 py-2.5 text-[13.5px] font-semibold text-[#0f766e] hover:bg-[#f7faf9]">
          {all ? t("less") : t("more", { n: list.length - 6 })}
        </button>
      )}
    </section>
  );
}

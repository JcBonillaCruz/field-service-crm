"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { ListRow } from "@/lib/customer-list";
import { SINCE, sinceStart } from "@/lib/customer-list";
import SelectMenu from "@/components/ui/SelectMenu";
import { OutlineTag } from "@/components/AppIcons";

// =====================================================================
// C.4e · Resumen arriba de la lista de clientes (todos los módulos):
//   Total de clientes · Nuevos (30 días / este mes / 2 meses / 3 meses / este año, se escoge) ·
//   Nuevos este año · Comerciales. Cada tarjeta es clic y filtra la lista.
// =====================================================================

function Art({ kind }: { kind: "all" | "new" | "year" | "com" }) {
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0 transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-105" aria-hidden="true">
      {kind === "all" && (<>
        <rect width="40" height="40" rx="11" fill="#e3f6f2" />
        <circle cx="25" cy="15" r="4" fill="#b6e6dd" stroke="#0f766e" strokeWidth="1.3" />
        <path d="M18.5 29a6.5 6.5 0 0 1 13 0z" fill="#b6e6dd" stroke="#0f766e" strokeWidth="1.3" strokeLinejoin="round" />
        <circle cx="16" cy="16.5" r="4.6" fill="#fff" stroke="#0f766e" strokeWidth="1.5" />
        <path d="M8 30a8 8 0 0 1 16 0z" fill="#14a39a" stroke="#0b1f3a" strokeWidth="1.4" strokeLinejoin="round" />
      </>)}
      {kind === "new" && (<>
        <rect width="40" height="40" rx="11" fill="#e8f0fe" />
        <circle cx="17" cy="16" r="5" fill="#fff" stroke="#2563eb" strokeWidth="1.5" />
        <path d="M8.5 30.5a8.5 8.5 0 0 1 17 0z" fill="#dbe7ff" stroke="#0b1f3a" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="28.5" cy="24.5" r="6" fill="#e8713a" />
        <path d="M28.5 21.6v5.8M25.6 24.5h5.8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      </>)}
      {kind === "year" && (<>
        <rect width="40" height="40" rx="11" fill="#fff1e6" />
        <rect x="9" y="11" width="22" height="20" rx="3" fill="#fff" stroke="#c2410c" strokeWidth="1.5" />
        <path d="M9 17h22" stroke="#c2410c" strokeWidth="1.4" /><path d="M14.5 8.5v5M25.5 8.5v5" stroke="#0b1f3a" strokeWidth="1.7" strokeLinecap="round" />
        <rect x="13" y="20.5" width="4" height="3.5" rx="1" fill="#e8713a" /><rect x="18.5" y="20.5" width="4" height="3.5" rx="1" fill="#ffd9bf" /><rect x="24" y="20.5" width="3.5" height="3.5" rx="1" fill="#ffd9bf" />
      </>)}
      {kind === "com" && (<>
        <rect width="40" height="40" rx="11" fill="#eef2ff" />
        <path d="M11 31V14.5l9-4.5v21" fill="#fff" stroke="#4338ca" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M20 31V17h9v14" fill="#e0e7ff" stroke="#4338ca" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M8.5 31h23" stroke="#0b1f3a" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M14 17h3M14 21h3M14 25h3M23 21h3M23 25h3" stroke="#4338ca" strokeWidth="1.3" strokeLinecap="round" />
      </>)}
    </svg>
  );
}

export default function CustomerStats({ customers, since, view, onSince, onView }: {
  customers: ListRow[]; since: string | null; view: string; onSince: (v: string | null) => void; onView: (v: string) => void;
}) {
  const t = useTranslations("customers");
  const [period, setPeriod] = useState<string>(since && since !== "year" ? since : "30d");
  const counts = useMemo(() => {
    const now = new Date();
    const n = (v: string) => { const f = sinceStart(v, now)!; return customers.filter((c) => new Date(c.created_at) >= f).length; };
    return {
      total: customers.length, res: customers.filter((c) => c.customer_type !== "commercial").length,
      com: customers.filter((c) => c.customer_type === "commercial").length, period: n(period), year: n("year"),
    };
  }, [customers, period]);
  const card = "group flex min-w-0 cursor-pointer items-center gap-3 rounded-2xl border bg-white px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[#14a39a] hover:shadow-[0_6px_18px_rgba(15,40,60,0.08)]";
  const on = "border-[#0f766e] ring-1 ring-[#0f766e]";
  const off = "border-[#e3e9ec]";
  const num = "block text-[19px] font-extrabold leading-tight tabular-nums text-[#0b1f3a]";
  const lab = "block truncate text-[12px] font-semibold text-[#5b6b80]";
  const periodOpts = SINCE.filter((v) => v !== "year").map((v) => ({ value: v, label: t(`since.${v}`) }));

  return (
    <div className="px-4 pb-3 pt-4 sm:px-8 lg:pt-0">{/* en el celular, aire entre "All customers" y las tarjetas */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <button type="button" className={`${card} ${!since && view === "all" ? on : off}`} onClick={() => { onSince(null); onView("all"); }}>
          <Art kind="all" />
          <span className="min-w-0"><span className={num}>{counts.total}</span><span className={lab}>{t("stTotal")}</span>
            <span className="block truncate text-[11px] text-[#7a8899]">{t("stSplit", { r: counts.res, c: counts.com })}</span></span>
        </button>
        <div role="button" tabIndex={0} className={`${card} ${since && since !== "year" ? on : off}`} onClick={() => onSince(period)} onKeyDown={(e) => { if (e.key === "Enter") onSince(period); }}>
          <Art kind="new" />
          {/* El periodo va ABAJO, dentro de la tarjeta (un botoncito que se despliega hacia abajo) */}
          <span className="min-w-0 flex-1"><span className={num}>{counts.period}</span><span className={lab}>{t("stNew")}</span>
            <span className="block min-w-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <SelectMenu size="chip" value={period} ariaLabel={t("stNew")} options={periodOpts} onChange={(v) => { setPeriod(v); if (since && since !== "year") onSince(v); }} />
            </span></span>
        </div>
        <button type="button" className={`${card} ${since === "year" ? on : off}`} onClick={() => onSince(since === "year" ? null : "year")}>
          <Art kind="year" />
          <span className="min-w-0"><span className={num}>{counts.year}</span><span className={lab}>{t("stYear", { y: new Date().getFullYear() })}</span></span>
        </button>
        <button type="button" className={`${card} ${view === "commercial" ? on : off}`} onClick={() => onView(view === "commercial" ? "all" : "commercial")}>
          <Art kind="com" />
          <span className="min-w-0"><span className={num}>{counts.com}</span><span className={lab}>{t("stCom")}</span></span>
        </button>
      </div>
      {since && (
        <div className="mt-2.5 flex items-center gap-2 text-[12.5px] text-[#5b6b80]">
          <OutlineTag tone="teal">{t("stShowing", { p: t(`since.${since}`) })}</OutlineTag>
          <button type="button" onClick={() => onSince(null)} className="font-bold text-[#0f766e] hover:underline">{t("stClear")}</button>
        </div>
      )}
    </div>
  );
}

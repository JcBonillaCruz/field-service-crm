"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import { r2 } from "@/lib/finance-period";
import { hourText, type Financed } from "@/lib/financing";
import { pdfFileName, type PdfBlock, type PdfDoc } from "@/lib/report-pdf";
import PdfViewer from "@/components/ui/PdfViewer";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";

// =====================================================================
// Paso F.3 · Reporte de pagos de una compra a pagos, para imprimir o mandar: "todo lo que te he pagado".
// Día, hora, a quién, con qué se pagó, número de transferencia y monto. Se puede sacar de todos o solo de una persona;
// si es solo de una, NO salen los pagos ni los totales de las demás.
// =====================================================================
const keyOf = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export default function PaymentReport({ purchase: f, company, onClose }: { purchase: Financed; company: string; onClose: () => void }) {
  const t = useTranslations("payReport");
  const fx = useFinTx();
  // Del más viejo al más nuevo; el enganche que no está en Gastos también cuenta
  const rows = useMemo(() => {
    const list = f.payments.map((p) => ({ day: p.paid_on.slice(0, 10), time: p.time ?? "", who: (p.vendor || f.vendor || "").trim(), mode: p.payment_mode, ref: p.reference ?? "", amount: Number(p.amount), down: p.kind === "down" }));
    if (Number(f.down_payment) > 0 && !f.payments.some((p) => p.kind === "down")) list.push({ day: f.purchased_on ?? "", time: "", who: (f.vendor || "").trim(), mode: null, ref: "", amount: Number(f.down_payment), down: true });
    return list.sort((a, b) => `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`));
  }, [f]);
  const people = useMemo(() => {
    const m = new Map<string, { key: string; name: string; total: number; n: number }>();
    rows.forEach((r) => { const k = keyOf(r.who), p = m.get(k) ?? { key: k, name: r.who || t("noName"), total: 0, n: 0 }; p.total = r2(p.total + r.amount); p.n++; m.set(k, p); });
    return Array.from(m.values()).sort((a, b) => b.total - a.total);
  }, [rows, t]);
  const [on, setOn] = useState<string[]>(() => people.map((p) => p.key));
  const [doc, setDoc] = useState<PdfDoc | null>(null);

  function make(keys: string[]) {
    const all = keys.length === people.length, sel = rows.filter((r) => keys.includes(keyOf(r.who))), who = people.filter((p) => keys.includes(p.key));
    const opening = all ? Number(f.opening_paid) || 0 : 0;
    const sum = r2(sel.reduce((a, r) => a + r.amount, 0) + opening), days = sel.map((r) => r.day).filter(Boolean);
    const blocks: PdfBlock[] = [
      { type: "kpis", items: all
        ? [{ label: t("kPaid"), value: fx.money(sum), tone: "pos" }, { label: t("kCount"), value: String(sel.length) }, { label: t("kTotal"), value: fx.money(f.total) }, { label: t("kOwed"), value: fx.money(f.owed) }]
        : [{ label: t("kPaid"), value: fx.money(sum), tone: "pos" }, { label: t("kCount"), value: String(sel.length) }] },
      { type: "table", columns: [{ label: t("cDate"), width: 17 }, { label: t("cTime"), width: 12 }, { label: t("cWho"), width: 22 }, { label: t("cMode"), width: 17 }, { label: t("cRef"), width: 24 }, { label: t("cAmount"), width: 14, align: "right" }],
        rows: [
          ...sel.map((r) => ({ cells: [{ text: r.day ? fx.fmtD(r.day) : "-", sub: r.down ? t("down") : undefined }, hourText(r.time) || "-", r.who || "-", r.mode ? fx.pay(r.mode) : "-", r.ref || "-", fx.money(r.amount)] })),
          ...(opening > 0 ? [{ cells: [t("undated"), "", "", "", "", fx.money(opening)] }] : []),
          { cells: [t("total"), "", "", "", "", fx.money(sum)], style: "result" as const },
        ] },
    ];
    if (who.length > 1) blocks.push({ type: "heading", text: t("byPerson") }, { type: "table", columns: [{ label: t("cWho"), width: 50 }, { label: t("kCount"), width: 25, align: "right" }, { label: t("cAmount"), width: 25, align: "right" }], rows: who.map((p) => ({ cells: [p.name, String(p.n), fx.money(p.total)] })) });
    const name = who.length === 1 ? who[0].name : "";
    setDoc({ title: t("title"), company, lang: fx.locale === "es" ? "es" : "en", fileName: pdfFileName(t("title"), f.name, all ? "" : who.map((p) => p.name).join(" ")),
      subtitle: [f.name, name ? t("paidTo", { name }) : "", days.length ? t("range", { a: fx.fmtD(days[0]), b: fx.fmtD(days[days.length - 1]) }) : ""].filter(Boolean).join(" · "), blocks });
  }

  if (doc) return <PdfViewer doc={doc} onClose={onClose} />;
  const missing = rows.filter((r) => !r.ref).length;
  return (
    <FloatModal open onClose={onClose} label={t("title")} width={460}>
      <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
        <div className="min-w-0"><h2 className="text-[17px] font-semibold text-[#0b1f3a]">{t("title")}</h2><p className="truncate text-[13px] text-slate-500">{f.name}</p></div>
        <FloatClose onClick={onClose} label={t("cancel")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("whose")}</p>
        <ul className="mt-1 divide-y divide-slate-100">
          {people.map((p) => (
            <li key={p.key}><label className="flex cursor-pointer items-center gap-3 py-2.5">
              <input type="checkbox" checked={on.includes(p.key)} onChange={() => setOn((l) => (l.includes(p.key) ? l.filter((k) => k !== p.key) : [...l, p.key]))} className="h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-[#0b1f3a]">{p.name}<span className="font-normal text-slate-500"> · {t("nPays", { n: p.n })}</span></span>
              <b className="shrink-0 text-[13.5px] font-semibold tabular-nums text-[#0b1f3a]">{fx.money(p.total)}</b>
            </label></li>
          ))}
        </ul>
        {!people.length && <p className="py-3 text-[13px] text-slate-500">{t("none")}</p>}
        {Number(f.opening_paid) > 0 && <p className="mt-2 text-[13px] font-medium text-[#b45309]">{t("undatedWarn", { amt: fx.money(f.opening_paid) })}</p>}
        {missing > 0 && <p className="mt-2 text-[13px] text-slate-500">{t("missingRef", { n: missing })}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
        <button type="button" onClick={onClose} className={ghostBtn}>{t("cancel")}</button>
        <button type="button" disabled={people.length > 0 && !on.length} onClick={() => make(on)} className={tealBtn}>{t("make")}</button>
      </div>
    </FloatModal>
  );
}

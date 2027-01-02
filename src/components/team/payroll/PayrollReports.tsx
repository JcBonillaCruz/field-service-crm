"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { PdfDoc } from "@/lib/report-pdf";
import { PayRun, loadPayrollYear, loadSavedPays } from "@/lib/payroll-settings";
import { detailPdf, subsPdf, summaryPdf } from "@/lib/payroll-pdf";
import PdfViewer from "@/components/ui/PdfViewer";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import PayWindow, { H, Lbl, White } from "@/components/team/payroll/PayWindow";
import { usePayTx } from "@/components/team/payroll/usePayTx";
import { CoInfo, useDocL } from "@/components/team/payroll/useDocL";

// Paso N.1b · Reportes de nómina en PDF: resumen, detalle por persona y subcontratistas (por el día en que se pagó)
export default function PayrollReports({ co, today, people, onClose, onExport, onSheet }: { co: CoInfo; today: string; people: { id: string; name: string }[]; onClose: () => void; onExport: () => void; onSheet?: () => void }) {
  const t = useTranslations("payHome"), L = useDocL(co);
  const { t: tp, fx } = usePayTx();
  const [kind, setKind] = useState<"summary" | "detail" | "subs">("summary");
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`), [to, setTo] = useState(today), [who, setWho] = useState("all");
  const [doc, setDoc] = useState<PdfDoc | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function make() {
    if (!from || !to || from > to) return setError(t("eOrder"));
    setBusy(true); setError("");
    try {
      const sb = createClient(), range = L.t("period", { a: L.date(from), b: L.date(to) });
      if (kind === "summary") {
        let runs: PayRun[] = [];
        for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) { const d = await loadPayrollYear(sb, co.id, y); if (!d) throw new Error(); runs = [...runs, ...d.runs]; }
        setDoc(summaryPdf(runs.filter((r) => r.paid_on >= from && r.paid_on <= to), range, L, fx.spanShort));
      } else {
        const pays = await loadSavedPays(sb, co.id, { from, to, ...(who !== "all" ? { user: who } : {}) });
        if (kind === "detail") setDoc(detailPdf(pays, range, L));
        else {
          const { data } = await sb.from("member_work_profiles").select("user_id, business_name").eq("company_id", co.id);
          setDoc(subsPdf(pays, Object.fromEntries((data ?? []).map((x) => [x.user_id as string, (x.business_name as string | null) ?? ""])), range, L));
        }
      }
    } catch { setError(t("docFail")); }
    setBusy(false);
  }
  return (
    <>
      <PayWindow title={t("reportsTitle")} onClose={onClose} busy={busy} error={error} cancel={tp("cancel")} save={busy ? t("making") : t("seePdf")} onSave={make}
        foot={<span className="flex flex-wrap gap-x-5"><button type="button" onClick={onExport} className="h-11 text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("excel")}</button>{onSheet && <button type="button" onClick={onSheet} className="h-11 text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("sheet")}</button>}</span>}>
        <White><H>{t("whichReport")}</H>
          <div role="radiogroup" aria-label={t("whichReport")}>{(["summary", "detail", "subs"] as const).map((k) => (
            <label key={k} className="flex min-h-[48px] cursor-pointer items-start gap-2.5 py-1.5"><input type="radio" name="pay-report" checked={kind === k} onChange={() => setKind(k)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0f766e]" />
              <span><b className="block font-semibold">{t(`r_${k}`)}</b><span className="block text-[12.5px] text-slate-600">{t(`rh_${k}`)}</span></span></label>))}</div></White>
        <div className="flex flex-wrap gap-3"><Lbl t={t("from")} w="w-[9.5rem]"><DatePicker value={from} onChange={setFrom} /></Lbl><Lbl t={t("to")} w="w-[9.5rem]"><DatePicker value={to} onChange={setTo} /></Lbl>
          {kind !== "summary" && <Lbl t={t("person")} w="w-[13rem]"><SelectMenu ariaLabel={t("person")} value={who} onChange={setWho} options={[{ value: "all", label: t("allPeople") }, ...people.map((p) => ({ value: p.id, label: p.name }))]} /></Lbl>}</div>
      </PayWindow>
      {doc && <PdfViewer doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

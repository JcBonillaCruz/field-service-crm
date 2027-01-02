"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { PdfDoc, buildReportPdf } from "@/lib/report-pdf";
import { SavedPay, loadSavedPays } from "@/lib/payroll-settings";
import { stubPdf } from "@/lib/payroll-pdf";
import PdfViewer from "@/components/ui/PdfViewer";
import { CoInfo, useDocL } from "@/components/team/payroll/useDocL";
import { sendReceipts } from "@/components/team/payroll/RunWizard";

// Paso N.1b · Recibo de pago: ver, descargar, imprimir y enviar. El acumulado del año se lee de los pagos guardados.
export default function ReceiptButtons({ co, pay, onMsg, only }: { co: CoInfo; pay: SavedPay; onMsg: (m: string) => void; only?: "view" }) {
  const t = useTranslations("payHome"), L = useDocL(co);
  const [doc, setDoc] = useState<PdfDoc | null>(null), [busy, setBusy] = useState("");
  async function make() {
    const y = pay.paid_on.slice(0, 4);
    return stubPdf(pay, await loadSavedPays(createClient(), co.id, { user: pay.user_id, from: `${Number(y) - 1}-12-01`, to: `${y}-12-31` }), L);
  }
  async function act(k: "view" | "down" | "print" | "send") {
    setBusy(k);
    try {
      if (k === "send") onMsg(await sendReceipts([pay.id], t as never));
      else if (k === "down") {
        const d = await make(), url = URL.createObjectURL(new Blob([await buildReportPdf(d) as BlobPart], { type: "application/pdf" })), a = document.createElement("a");
        a.href = url; a.download = d.fileName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      } else setDoc(await make());
    } catch { onMsg(t("docFail")); }
    setBusy("");
  }
  const b = "h-11 whitespace-nowrap rounded-lg px-2 text-[13.5px] font-semibold text-[#0f766e] transition-colors hover:bg-[#e9f7f4] disabled:opacity-50";
  return (
    <>
      <span className="flex flex-wrap gap-1">
        <button type="button" disabled={!!busy} onClick={() => act("view")} className={b}>{only ? t("seeReceipt") : t("view")}</button>
        {!only && <><button type="button" disabled={!!busy} onClick={() => act("down")} className={b}>{t("download")}</button>
          <button type="button" disabled={!!busy} onClick={() => act("print")} className={b}>{t("print")}</button>
          <button type="button" disabled={!!busy} onClick={() => act("send")} className={b}>{busy === "send" ? t("sending") : t("send")}</button></>}
      </span>
      {doc && <PdfViewer doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

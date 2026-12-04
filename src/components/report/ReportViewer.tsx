"use client";

import { useEffect, useRef, useState } from "react";
import PdfPages from "@/components/ui/PdfPages";

// =====================================================================
// Paso 7.7 · Lo que ve el cliente al abrir el enlace del reporte: encabezado con la compañía,
// el reporte como hojas de papel (igual en computadora y celular) y botones Descargar / Imprimir.
// Si el reporte se mandó con la factura, también "Ver factura".
// =====================================================================
const T = {
  en: { title: "Service report", for: "Prepared for", download: "Download", print: "Print", invoice: "View invoice", loading: "Loading your report…", error: "The report couldn't be loaded. Try downloading it.", call: "Call", email: "Email" },
  es: { title: "Reporte de servicio", for: "Preparado para", download: "Descargar", print: "Imprimir", invoice: "Ver factura", loading: "Cargando su reporte…", error: "No se pudo cargar el reporte. Intente descargarlo.", call: "Llamar", email: "Correo" },
};
const Icon = ({ d, className = "h-4 w-4" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export default function ReportViewer({ token, lang, company, logo, number, customer, date, phone, email, invoiceToken }: {
  token: string; lang: "en" | "es"; company: string; logo: string | null; number: string; customer: string; date: string;
  phone: string | null; email: string | null; invoiceToken: string | null;
}) {
  const L = T[lang] ?? T.en;
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [err, setErr] = useState(false);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const pdfUrl = `/report/${token}/pdf`;

  useEffect(() => {
    let alive = true;
    fetch(pdfUrl).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => { if (alive) setBytes(new Uint8Array(b)); }).catch(() => { if (alive) setErr(true); });
    return () => { alive = false; frame.current?.remove(); };
  }, [pdfUrl]);

  function print() {
    const mobile = window.matchMedia("(pointer: coarse) and (max-width: 1023px)").matches;
    if (mobile || !bytes) { window.open(pdfUrl, "_blank"); return; }
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
    frame.current?.remove();
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    f.src = url; document.body.appendChild(f); frame.current = f;
    f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.open(pdfUrl, "_blank"); } };
  }

  const btn = "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[14px] font-semibold transition-all hover:-translate-y-0.5";
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[900px] flex-wrap items-center gap-3 px-4 py-4">
          {logo ? <img src={logo} alt={company} className="h-11 max-w-[150px] object-contain" />
            : <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#e9f7f4] text-[17px] font-bold text-[#0f766e]">{company.slice(0, 1)}</span>}
          <div className="mr-auto min-w-0">
            <p className="truncate text-[13px] text-slate-500">{company}</p>
            <p className="truncate text-[17px] font-semibold text-[#0b1f3a]">{L.title} · {number}</p>
            <p className="truncate text-[12.5px] text-slate-400">{L.for} {customer} · {date}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {invoiceToken && <a href={`/share/${invoiceToken}`} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:border-[#0f766e] hover:text-[#0f766e]`}>
              <Icon d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4" />{L.invoice}</a>}
            <button type="button" onClick={print} className={`${btn} hidden border border-slate-200 bg-white text-slate-700 hover:border-[#0f766e] hover:text-[#0f766e] sm:inline-flex`}>
              <Icon d="M7 8V4h10v4M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14h10v6H7z" />{L.print}</button>
            <a href={`${pdfUrl}?dl=1`} className={`${btn} bg-[#0f766e] text-white shadow-[0_6px_16px_rgba(15,118,110,0.25)] hover:bg-[#0d6560]`}>
              <Icon d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" />{L.download}</a>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[900px] px-2 py-6 sm:px-6">
        {err ? <p className="rounded-xl bg-white px-4 py-6 text-center text-[14px] text-slate-600">{L.error}</p>
          : !bytes ? <div className="flex flex-col items-center gap-3 py-24 text-[14px] text-slate-500"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#d7f1eb] border-t-[#0f766e]" />{L.loading}</div>
          : <PdfPages bytes={bytes} />}
        {(phone || email) && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:border-[#0f766e] hover:text-[#0f766e]`}>
              <Icon d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />{L.call} {company}</a>}
            {email && <a href={`mailto:${email}`} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:border-[#0f766e] hover:text-[#0f766e]`}>
              <Icon d="M4 6h16v12H4zM4 7l8 6 8-6" />{L.email}</a>}
          </div>
        )}
      </div>
    </>
  );
}

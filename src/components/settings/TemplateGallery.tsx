"use client";

import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CATEGORIES, TEMPLATE_DEFS, TplDef, detailOf, tplOf } from "@/lib/pdf-templates";
import { SalesDoc, SalesLine, SalesPrefs, docStatus, pdfOf } from "@/lib/sales";
import DocPaper from "@/components/sales/DocPaper";
import { savePdf } from "@/components/sales/TemplateModals";
import DesignGallery from "@/components/ui/DesignGallery";
import { Toast } from "@/components/sales/SalesBits";

// Miniatura real del documento con esa plantilla
const Thumb = memo(function Thumb({ tpl, doc, lines, prefs, company, on }: { on: boolean; tpl: TplDef; doc: SalesDoc; lines: SalesLine[]; prefs: SalesPrefs; company: string }) {
  const lang = useLocale() === "es" ? "es" : "en";
  const p = { ...prefs, pdf_settings: { ...prefs.pdf_settings, template: tpl.id, ...(on ? {} : { accent: "", accent2: "" }) } };
  // Se achica al ancho real de la tarjeta (antes era un tamaño fijo y se cortaba a la derecha)
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setScale(el.clientWidth / 820);
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="pointer-events-none relative aspect-[820/1000] overflow-hidden bg-white">
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: 820, transform: `scale(${scale})` }}>
        <DocPaper doc={doc} lines={lines} prefs={p} companyName={company} ribbon={false} stack={false} lang={lang} />
      </div>
    </div>
  );
});

export default function TemplateGallery({ companyId, prefs, company, sample, sampleLines, back, kind }: {
  companyId: string; prefs: SalesPrefs; company: string; sample: SalesDoc; sampleLines: SalesLine[]; back: string | null; kind: "quote" | "invoice";
}) {
  const tr = useTranslations("tplGallery");
  const lang = useLocale() === "es" ? "es" : "en";
  const catName = (id: string) => tr(`cat.${id}`);
  const router = useRouter();
  const [current, setCurrent] = useState(tplOf(pdfOf(prefs.pdf_settings).template).id);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const cats = useMemo(() => [...CATEGORIES].sort((a, b) => Number(b.id === "premium") - Number(a.id === "premium")).map((c) => ({ id: c.id as string, name: catName(c.id) })), []); // eslint-disable-line react-hooks/exhaustive-deps

  const saved = { main: prefs.pdf_settings.accent ?? "", detail: prefs.pdf_settings.accent2 ?? "" };
  async function use(id: string, c: { main: string; detail: string }) {
    setBusy(id);
    const { error } = await savePdf(companyId, { ...prefs.pdf_settings, template: id, accent: c.main, accent2: c.detail });
    setBusy("");
    if (error) { setToast(tr("eSave")); setTimeout(() => setToast(""), 3000); return; }
    setCurrent(id);
    setToast(tr("nowYours", { name: tplOf(id).name }));
    // Te regresa solo al documento donde estabas (o a la lista), ya con el cambio
    setTimeout(() => {
      if (window.opener && !back) { window.close(); return; }
      window.location.href = back || (kind === "quote" ? "/dashboard/quotes" : "/dashboard/invoices");
    }, 450);
  }

  return (
    <>
      <DesignGallery title={tr("title")} onClose={() => (back ? router.push(back) : router.back())} cats={cats} items={TEMPLATE_DEFS.map((t) => ({ id: t.id, name: t.name, cat: t.category }))} current={current} busy={busy} onUse={use}
        top={<Link prefetch={false} href={back || "/dashboard/settings"} className="text-[13px] font-medium text-[#0f766e] hover:underline">← {back ? (kind === "quote" ? tr("backQuote") : tr("backInvoice")) : tr("all")}</Link>}
        base={(id) => ({ main: tplOf(id).accent, detail: detailOf(id) })} start={(id) => (id === current ? saved : { main: "", detail: "" })}
        thumb={(id) => <Thumb on={id === current} tpl={tplOf(id)} doc={sample} lines={sampleLines} prefs={prefs} company={company} />}
        paper={(id, c) => <DocPaper doc={sample} lines={sampleLines} prefs={{ ...prefs, pdf_settings: { ...prefs.pdf_settings, template: id, accent: c.main, accent2: c.detail } }} companyName={company} status={docStatus(sample)} lang={lang} />} />
      <Toast text={toast} />
    </>
  );
}

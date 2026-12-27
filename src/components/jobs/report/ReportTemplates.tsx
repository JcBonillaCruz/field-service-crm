"use client";

import { memo, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import PopLayer from "@/components/jobs/forms/PopLayer";
import DesignGallery from "@/components/ui/DesignGallery";
import PdfPages from "@/components/ui/PdfPages";
import { ART_FOOT, ART_W, Shape, artColor, artOf } from "@/lib/pdf-art";
import { SRTemplate, SR_TEMPLATES, SR_TPL, SRTplCfg, buildServiceReportPdf, tplColors } from "@/lib/service-report-pdf";
import { ReportSample, reportSampleDoc, sampleOf } from "@/lib/report-sample";
import { reportTx } from "@/lib/doc-lang";
import type { SRShow } from "@/lib/service-report";

// Color mezclado con blanco (fondos suaves), igual que en el PDF
const soft = (h: string, k = 0.92) => { const n = parseInt(h.slice(1), 16), f = (v: number) => Math.round(v + (255 - v) * k); return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const Shapes = ({ list, color, y = 0 }: { list: Shape[]; color: string; y?: number }) => (
  <g transform={`translate(0 ${y})`}>{list.map((q, i) => <path key={i} d={q.d} fill={q.w ? "none" : artColor(q, color)} stroke={q.w ? artColor(q, color) : "none"} strokeWidth={q.w ?? 0} opacity={q.o ?? 1} />)}</g>
);

// =====================================================================
// Paso P.3 · Miniatura de cada diseño del reporte: la hoja carta dibujada en SVG con las mismas medidas del PDF
// (no se arma un PDF por cada una, así la pantalla abre rápido aunque haya 25).
// =====================================================================
export const ReportPaper = memo(function ReportPaper({ t, brand, name, lang, mod }: { t: SRTemplate; brand: string | null; name: string; lang: "en" | "es"; mod?: string | null }) {
  const c = tplColors(t, brand), R = reportTx(lang), i = lang === "es" ? 0 : 1, s = sampleOf(mod);
  const art = c.art ? artOf(c.art) : null, L = 44, W = 568, ink = "#0b1f3a", gray = "#5b6b80";
  const co = cut(name || "BrightPro", 26), num = R.jobNo("JOB-000123");
  let y = 0; // donde sigue el contenido
  let head: React.ReactNode;
  const contact = ["(469) 555-0100", "1206 Main St, Dallas, TX"];
  const left = (nameC: string, titleC: string, top: number, caps = false) => (<>
    <text x={L} y={top + 18} fontSize="18" fontWeight="700" fill={nameC}>{co}</text>
    {contact.map((l, n) => <text key={l} x={W} y={top + 12 + n * 13} fontSize="10" textAnchor="end" fill={gray}>{l}</text>)}
    <text x={L} y={top + 68} fontSize={caps ? 20 : 24} fontWeight="700" fill={titleC}>{caps ? R.title.toUpperCase() : R.title}</text>
    {caps ? <rect x={L} y={top + 78} width={W - L} height="0.8" fill={ink} /> : <rect x={L} y={top + 77} width="46" height="3.4" fill={c.accent} />}
    <text x={W} y={top + 66} fontSize="10.5" fontWeight="700" textAnchor="end" fill={c.primary}>{num}</text>
  </>);
  if (art) {
    if (art.mode === "band") {
      head = <><Shapes list={art.top} color={c.primary} /><text x={L} y="44" fontSize="17" fontWeight="700" fill="#fff">{cut(co, 22)}</text><text x={W} y="42" fontSize="21" fontWeight="700" textAnchor="end" fill="#fff">{R.title}</text><text x={W} y="58" fontSize="10" textAnchor="end" fill="#fff">{num}</text>
        {contact.map((l, n) => <text key={l} x={L} y={art.h + 18 + n * 13} fontSize="10" fill={gray}>{l}</text>)}</>;
      y = art.h + 66;
    } else { const top = 34 + (art.drop ?? 0); head = <><Shapes list={art.top} color={c.primary} />{left(c.primary, c.primary, top)}</>; y = top + 112; }
  } else if (c.header === "band") {
    head = <><rect width="612" height="118" fill={c.head} /><rect y="118" width="612" height="4" fill={c.accent} /><text x={L} y="48" fontSize="16" fontWeight="700" fill="#fff">{cut(co, 24)}</text>
      {contact.map((l, n) => <text key={l} x={L} y={66 + n * 13} fontSize="10" fill="#dbe3ee">{l}</text>)}<text x={W} y="50" fontSize="21" fontWeight="700" textAnchor="end" fill="#fff">{R.title}</text><text x={W} y="67" fontSize="10.5" textAnchor="end" fill={c.accent}>{num}</text></>;
    y = 150;
  } else if (c.header === "boxed") {
    head = <><rect x="34" y="34" width="544" height="112" rx="14" fill={soft(c.primary)} />{left(c.primary, c.primary, 46)}</>; y = 174;
  } else if (c.header === "centered") {
    head = <g textAnchor="middle"><text x="306" y="58" fontSize="15" fontWeight="700" fill={c.primary}>{co}</text><text x="306" y="74" fontSize="9.5" fill={gray}>{contact.join("  ·  ")}</text><rect x={L} y="88" width={W - L} height="0.9" fill={c.accent} />
      <text x="306" y="118" fontSize="20" fontWeight="700" fill={ink}>{R.title.toUpperCase()}</text><text x="306" y="135" fontSize="10" fill={c.accent}>{num}</text><rect x={L} y="147" width={W - L} height="0.9" fill={c.accent} /></g>;
    y = 176;
  } else {
    const top = c.header === "topbar" ? 50 : 42;
    head = <>{c.header === "topbar" && <rect width="612" height="10" fill={c.primary} />}{c.header === "sidebar" && <rect width="14" height="792" fill={c.primary} />}{left(c.primary, c.header === "topbar" ? c.primary : ink, top, c.heading === "caps")}</>;
    y = top + 112;
  }
  const facts: [string, string][] = [[R.serviceDate, lang === "es" ? "27 dic 2026" : "Dec 27, 2026"], [R.tech, "Carlos M."], [R.type, cut(s.type[i], 22)]];
  const fy = y + 28, solid = c.facts === "solid", fw = (W - L) / 3;
  const H = ({ yy, text }: { yy: number; text: string }) => c.heading === "pill" ? <><rect x={L} y={yy - 14} width={text.length * 6.6 + 24} height="20" rx="10" fill={c.primary} /><text x={L + 12} y={yy} fontSize="11.5" fontWeight="700" fill="#fff">{text}</text></>
    : c.heading === "dot" ? <><circle cx={L + 4} cy={yy - 4} r="4" fill={c.accent} /><text x={L + 14} y={yy} fontSize="13" fontWeight="700" fill={ink}>{text}</text></>
    : c.heading === "underline" ? <><text x={L} y={yy} fontSize="13" fontWeight="700" fill={c.primary}>{text}</text><rect x={L} y={yy + 6} width={W - L} height="0.9" fill={c.accent} /></>
    : c.heading === "caps" ? <text x={L} y={yy} fontSize="11" fontWeight="700" fill={ink}>{text.toUpperCase()}</text>
    : <><rect x={L} y={yy - 11} width="3" height="14" fill={c.accent} /><text x={L + 10} y={yy} fontSize="13" fontWeight="700" fill={ink}>{text}</text></>;
  const a = fy + 86, b = a + 58, d = b + 134;
  return (
    <svg viewBox="0 0 612 792" className="block h-auto w-full bg-white" fontFamily="Helvetica, Arial, sans-serif" aria-hidden="true">
      <rect width="612" height="792" fill="#fff" />
      {art?.bottom && <Shapes list={art.bottom} color={c.primary} y={792 - ART_FOOT} />}
      {head}
      <text x={L} y={y} fontSize="14" fontWeight="700" fill={ink}>Maria Lopez</text><text x={L} y={y + 15} fontSize="10.5" fill={gray}>1420 Maple Street, Plano, TX 75074</text>
      {c.facts === "lines" ? <><rect x={L} y={fy} width={W - L} height="0.8" fill="#e2e8f0" /><rect x={L} y={fy + 50} width={W - L} height="0.8" fill="#e2e8f0" /></>
        : c.facts === "outline" ? [0, 1, 2].map((n) => <g key={n}><rect x={L + n * (fw + 4)} y={fy} width={fw - 8} height="50" rx="8" fill="#fff" stroke="#e2e8f0" /><rect x={L + n * (fw + 4) + 8} y={fy + 10} width="2" height="30" fill={c.accent} /></g>)
        : <rect x={L} y={fy} width={W - L} height="50" rx="10" fill={solid ? c.primary : soft(c.primary)} />}
      {facts.map(([k, v], n) => <g key={k}><text x={L + n * fw + 16} y={fy + 19} fontSize="8" fontWeight="700" fill={solid ? "#e2e8f0" : gray}>{k.toUpperCase()}</text><text x={L + n * fw + 16} y={fy + 36} fontSize="12" fontWeight="700" fill={solid ? "#fff" : ink}>{v}</text></g>)}
      <H yy={a} text={R.reason} /><text x={L + 10} y={a + 24} fontSize="11" fill={gray}>{s.reason[i]}</text>
      <H yy={b} text="Checklist" />
      {s.checks.map((k, n) => <g key={n}><rect x={L + 10} y={b + 17 + n * 22} width="11" height="11" rx="2.5" fill={c.primary} /><path d={`M ${L + 12.6} ${b + 22.8 + n * 22} l 2.2 2.4 l 3.8 -4.7`} fill="none" stroke="#fff" strokeWidth="1.5" /><text x={L + 30} y={b + 26.5 + n * 22} fontSize="11.5" fill={ink}>{k[i]}</text></g>)}
      <H yy={d} text={R.items} />
      {s.items.map((k, n) => <g key={n}><text x={L + 10} y={d + 28 + n * 24} fontSize="11.5" fill={ink}>{k[i]}</text><text x={W - 8} y={d + 28 + n * 24} fontSize="11.5" textAnchor="end" fill={ink}>1</text><rect x={L} y={d + 36 + n * 24} width={W - L} height="0.8" fill="#e2e8f0" /></g>)}
    </svg>
  );
});

const HAS_ART = (t: SRTemplate) => Boolean((SR_TPL[t] as SRTplCfg).art);
const ART = SR_TEMPLATES.filter(HAS_ART), PLAIN = SR_TEMPLATES.filter((t) => !HAS_ART(t));

// Fotos de muestra para la vista previa (dibujadas aquí mismo, no se descargan)
async function samplePhotos(): Promise<Uint8Array[]> {
  const make = async (a: string, b: string) => {
    const c = document.createElement("canvas"); c.width = 480; c.height = 320; const g = c.getContext("2d"); if (!g) return null;
    const f = g.createLinearGradient(0, 0, 480, 320); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, 480, 320);
    g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.arc(360, 90, 34, 0, 7); g.fill(); g.beginPath(); g.moveTo(40, 280); g.lineTo(180, 120); g.lineTo(270, 220); g.lineTo(330, 165); g.lineTo(440, 280); g.fill();
    const o: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.8)); return o ? new Uint8Array(await o.arrayBuffer()) : null;
  };
  const two = await Promise.all([make("#94a3b8", "#64748b"), make("#5eead4", "#0f766e")]);
  return two.flatMap((x) => (x ? [x] : []));
}

// ---------- Galería del reporte: la misma pantalla que las plantillas PDF ----------
export default function ReportGallery({ value, brand, show, message, cleaning, sample, onPick, onClose }: {
  value: SRTemplate; brand: string | null; show: SRShow; message: string; cleaning: boolean; sample: ReportSample; onPick: (t: SRTemplate) => void; onClose: () => void;
}) {
  const t = useTranslations("srStudio");
  const T = useTranslations("srDefaults");
  const items = [...ART, ...PLAIN].map((id) => ({ id, name: `${t(`tpl.${id}`)}${HAS_ART(id) ? " ✦" : ""}`, cat: HAS_ART(id) ? "premium" : "standard" }));
  return (
    <PopLayer onClose={onClose} label={T("choose")} z={110} className="items-center justify-center bg-[#0b1f3a]/60 p-0 sm:p-5">
      <div className="h-full w-full max-w-[1400px] overflow-y-auto bg-[#f6f8f9] shadow-[0_30px_80px_rgba(0,0,0,0.35)] sm:rounded-[24px]">
        <DesignGallery title={T("choose")} onClose={onClose} cats={[{ id: "premium", name: "Premium" }, { id: "standard", name: T("standard") }]} items={items} current={value} busy=""
          onUse={(id) => { onPick(id as SRTemplate); onClose(); }}
          top={<button type="button" onClick={onClose} className="text-[13px] font-medium text-[#0f766e] hover:underline">← {T("back")}</button>}
          thumb={(id) => <ReportPaper t={id as SRTemplate} brand={brand} name={sample.company.name} lang={sample.lang} mod={sample.mod} />}
          paper={(id) => <ReportPdf key={id} {...{ brand, show, message, cleaning, sample }} tp={id as SRTemplate} />} />
      </div>
    </PopLayer>
  );
}

// El PDF de verdad, con el logo de la compañía y lo que tiene encendido en "Qué incluir"
function ReportPdf({ tp, brand, show, message, cleaning, sample }: { tp: SRTemplate; brand: string | null; show: SRShow; message: string; cleaning: boolean; sample: ReportSample }) {
  const t = useTranslations("srStudio");
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const photos = show.photos ? await samplePhotos() : [];
      const b = await buildServiceReportPdf(reportSampleDoc({ ...sample, template: tp, brand, show, message, cleaning, photos }));
      if (alive) setBytes(b);
    })().catch(() => { if (alive) setErr(true); });
    return () => { alive = false; };
  }, [tp]); // eslint-disable-line react-hooks/exhaustive-deps
  return err ? <p className="mx-auto max-w-[720px] rounded-xl bg-white py-16 text-center text-[14px] text-slate-500">{t("eBuild")}</p> : <PdfPages bytes={bytes} />;
}

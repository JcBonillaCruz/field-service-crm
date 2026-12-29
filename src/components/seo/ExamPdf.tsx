"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { docLangOf } from "@/lib/doc-lang";
import { pdfFileName } from "@/lib/report-pdf";
import type { LocalScan } from "@/lib/seo-data";
import type { Lang } from "@/lib/seo-portal";
import { ExamFull, sortFinds } from "@/lib/seo-exam";
import { EXAM_PARTS, ExamPart, ExamPdfOpts, buildExamPdf, examLang, examModel, examText } from "@/lib/seo-exam-pdf";
import { SeoBrand, SeoStyle, seoFonts, seoTpl } from "@/lib/seo-pdf-draw";
import PdfPages from "@/components/ui/PdfPages";
import { usePoints } from "@/components/seo/SeoScans";
import { PdfGallery, SendPdf, downPdf, printPdf, useBuilt } from "@/components/seo/PdfKit";
import { Dots, Icon, PAGE, TickBox, sCard, sH2, sInput, sLink, sPri, sSec, sSub, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";

export type ExamPdfInfo = { active: boolean; opts: ExamPdfOpts; sent_at: string | null; who: { person: string; language: string | null; email: string | null; phone: string | null }; style: { tpl: string | null; c1: string | null; c2: string | null } | null };
// Los textos propios de la auditoría; los demás son los del reporte del mes
const OWN = new Set(["sentOn", "title", "sub", "langQ", "designT", "sendT", "byMail", "noMail", "again", "okMail", "okLink", "mailBad", "noteS"]);

// =====================================================================
// Paso M.5f3 · La auditoría en PDF: qué incluye, qué puntos salen, mensaje, idioma, diseño, bajar, imprimir y mandar.
// "Cómo se arregla" viene apagado: es el trabajo de la agencia. Las cuentas y el dibujo están en lib/seo-exam-pdf.ts.
// =====================================================================
export default function ExamPdf({ companyId, x, info, scans, link, brand }: { companyId: string; x: ExamFull; info: ExamPdfInfo; scans: LocalScan[]; link: string | null; brand: SeoBrand }) {
  const e = x.exam, d = e.data, f = useSeoFmt(x.today), t = useCallback((k: string, v?: Record<string, string | number>) => f.t(OWN.has(k) ? `xa.pdf.${k}` : `pdf.${k}`, v), [f]), tx = (k: string, v?: Record<string, string | number>) => f.t(`xa.pdf.${k}`, v);
  const [toast, say] = useSeoToast(), [o, setO] = useState<ExamPdfOpts>(info.opts), [win, setWin] = useState<"design" | "send" | null>(null), [sentAt, setSentAt] = useState(info.sent_at), [pick, setPick] = useState(false);
  const own = useMemo(() => examLang(d), [d]), lang: Lang = o.lang ?? docLangOf(info.who.language), off = useMemo(() => o.off ?? [], [o]), skip = o.skip ?? [];
  const st: SeoStyle = useMemo(() => { const s = o.tpl ? o : info.style; return { tpl: seoTpl(s?.tpl).id, main: s?.c1 ?? "", detail: s?.c2 ?? "" }; }, [o, info.style]);
  // El mapa: la palabra que escogió la auditoría o la primera que se quiere ganar, con su escaneo más nuevo de ese día o antes
  const scan = useMemo(() => { for (const k of [d.word, ...(d.targets ?? []).map((q) => q.k)]) { const l = scans.filter((s) => s.k === k); if (l.length) return l.reduce((a, b) => (b.d >= a.d ? b : a)); } return null; }, [d, scans]);
  const { got } = usePoints(e.client_id, scan ? [scan.key] : []), pts = scan ? got[scan.key] : null, ready = pts !== undefined;
  const m = useMemo(() => examModel(x, pts?.length ? scan : null, o, lang), [x, pts, scan, o, lang]), make = (s: SeoStyle) => seoFonts().then((q) => buildExamPdf(m, pts ?? null, s, brand, q, off));
  const pdf = useBuilt(() => make(st), JSON.stringify([m, st, off, brand]), ready), have = EXAM_PARTS.filter((p) => p !== "fix" && m.has[p]), any = have.some((p) => !off.includes(p));
  const file = pdfFileName(examText(lang).file, e.client.normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 50), e.day), finds = useMemo(() => sortFinds(d.finds), [d]), left = finds.filter((q) => !skip.includes(q.id) && !e.confirmed[q.id]).length;

  // ---------- Guardar solo: un momento después del último cambio, y también al salirse ----------
  const wait = useRef<{ o: ExamPdfOpts; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flush = useCallback(async () => { const w = wait.current; if (!w) return; wait.current = null; clearTimeout(w.timer); const { error } = await createClient().rpc("seo_exam_pdf_save", { p_id: e.id, p: w.o }); if (error) say(f.t("pdf.saveFail")); }, [e.id, say, f]);
  const last = useRef(flush); last.current = flush;
  useEffect(() => { const go = () => { if (document.visibilityState === "hidden") last.current(); }; document.addEventListener("visibilitychange", go); return () => { document.removeEventListener("visibilitychange", go); last.current(); }; }, []);
  const set = (p: ExamPdfOpts) => { const n = { ...o, ...p }; setO(n); if (wait.current) clearTimeout(wait.current.timer); wait.current = { o: n, timer: setTimeout(() => last.current(), 800) }; };
  const flip = (p: ExamPart) => set({ off: off.includes(p) ? off.filter((q) => q !== p) : [...off, p] }), ok = Boolean(pdf.bytes && pdf.fresh && any), line = "border-t border-[#edf1f3]";
  const tick = (label: string, on: boolean, go: () => void, small = false) => <div onClick={go} className={`flex ${small ? "min-h-[42px] text-[13.5px]" : "min-h-[46px] text-[14px]"} cursor-pointer items-center justify-between gap-3`}><span className="min-w-0 break-words py-1.5">{label}</span><TickBox on={on} onClick={go} label={label} /></div>;
  return (
    <div className={PAGE}>
      <Link prefetch={false} href={`/dashboard/marketing/audits/${e.id}`} className="-ml-1 mb-2 inline-flex h-8 items-center gap-1 text-[13px] font-semibold text-[#55657a] hover:text-[#0b1f3a]"><Icon n="left" size={15} />{tx("back")}</Link>
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="break-words text-[20px] font-bold tracking-tight">{t("title", { x: e.client })}</h1><p className="mt-0.5 text-[13px] text-[#55657a]">{sentAt ? t("sentOn", { day: f.stamp(sentAt).toLowerCase() }) : t("sub")}</p></div>
        <div className="flex flex-wrap gap-2.5 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
          <button type="button" onClick={() => setWin("design")} className={sSec}><Icon n="pencil" />{t("design")}</button>
          <button type="button" disabled={!ok} onClick={() => printPdf(pdf.bytes!, file)} className={sSec}><Icon n="file" />{t("print")}</button>
          <button type="button" disabled={!ok} onClick={() => downPdf(pdf.bytes!, file)} className={sSec}><Icon n="down" />{t("down")}</button>
          <button type="button" disabled={!ok || !info.active} onClick={() => setWin("send")} className={sPri}><Icon n="send" />{t("sendTo")}</button></div>
      </header>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(300px,416px)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <section className={`${sCard} px-5 py-[18px]`}><Dots label={t("langQ")} value={lang} options={[{ value: "es" as Lang, label: t("es") }, { value: "en" as Lang, label: t("en") }]} onChange={(v) => set({ lang: v })} />
            {lang !== own && <p className={`mt-3 ${sSub}`}>{tx(`other.${own}`)}</p>}</section>
          <section className={`${sCard} px-5 pb-2 pt-[18px]`}><h2 className={`mb-2.5 ${sH2}`}>{t("what")}</h2>
            <ul>{have.map((p) => <li key={p} className={line}>{tick(tx(`part.${p}`), !off.includes(p), () => flip(p))}
              {p === "finds" && !off.includes("finds") && <div className="pb-2.5 pl-4">{m.has.fix && <>{tick(tx("part.fix"), Boolean(o.fix), () => set({ fix: !o.fix }), true)}<p className={`-mt-1 pb-1.5 pr-9 ${sSub}`}>{tx("fixS")}</p></>}
                <button type="button" aria-expanded={pick} onClick={() => setPick(!pick)} className={`min-h-[40px] ${sLink}`}>{tx(pick ? "pickHide" : "pick", { a: finds.length - skip.length, b: finds.length })}</button>
                {pick && <ul>{finds.map((q) => <li key={q.id} className={line}>{tick(q.title, !skip.includes(q.id), () => set({ skip: skip.includes(q.id) ? skip.filter((k) => k !== q.id) : [...skip, q.id] }), true)}</li>)}</ul>}</div>}</li>)}</ul></section>
          <section className={`${sCard} px-5 py-[18px]`}><h2 className={sH2}>{t("note")}</h2><p className={`mb-2.5 ${sSub}`}>{t("noteS")}</p>
            <textarea aria-label={t("note")} rows={5} maxLength={600} value={o.note?.[lang] ?? m.auto} onChange={(q) => set({ note: { ...o.note, [lang]: q.target.value } })} onBlur={() => { if (o.note?.[lang] !== undefined && !o.note[lang]!.trim()) set({ note: { ...o.note, [lang]: undefined } }); }} className={`${sInput} !h-auto resize-y py-3 !text-[14.5px] font-normal leading-relaxed max-sm:!text-[16px]`} />
            {o.note?.[lang] !== undefined && o.note[lang] !== m.auto && <button type="button" onClick={() => set({ note: { ...o.note, [lang]: undefined } })} className={`min-h-[40px] ${sLink}`}>{t("noteAuto")}</button>}</section>
        </div>
        <div className="relative min-w-0" aria-busy={!pdf.fresh}>
          {!any ? <p className="py-16 text-center text-[14px] text-[#55657a]">{tx("none")}</p> : pdf.bad ? <p role="alert" className="py-16 text-center text-[14px] text-[#55657a]">{t("fail")} <button type="button" onClick={() => window.location.reload()} className={sLink}>{f.t("msg.retry")}</button></p>
            : <><p role="status" className="sr-only">{pdf.fresh ? "" : t("building")}</p><PdfPages bytes={pdf.bytes} className="[&>img]:mx-0 [&>img]:max-w-[960px]" /></>}
        </div>
      </div>
      {win === "design" && <PdfGallery id={e.id} make={make} st={st} title={t("designT")} onClose={() => setWin(null)} onUse={(s) => { set({ tpl: s.tpl, c1: s.main, c2: s.detail }); setWin(null); }} />}
      {win === "send" && pdf.bytes && <SendPdf who={info.who} client={e.client_id} bytes={pdf.bytes} file={file} name="a" body={{ exam: e.id, lang, note: m.note }} companyId={companyId} link={link} sentAt={sentAt} t={t} f={f} say={say} before={flush} onSent={() => setSentAt(new Date().toISOString())} onClose={() => setWin(null)}
        hello={(n) => ({ es: `Hola ${n}, ya está la auditoría de tu negocio. La ves aquí, sin contraseña:`, en: `Hi ${n}, the audit of your business is ready. See it here, no password:` })[lang]}
        warn={left > 0 && <p className={`flex items-start gap-2.5 pt-3 text-[13.5px] ${line}`}><Icon n="warn" size={19} color="#b34a17" width={2} /><span>{tx("left", { n: left })}</span></p>} />}
      {toast}
    </div>
  );
}

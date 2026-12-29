"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import { docLangOf } from "@/lib/doc-lang";
import { pdfFileName } from "@/lib/report-pdf";
import { fmtDate } from "@/lib/seo";
import type { Lang } from "@/lib/seo-portal";
import { PARTS, Part, PdfOpts, Points, RepData, firstMonth, modelOf, monthsOf } from "@/lib/seo-pdf";
import { SeoBrand, SeoStyle, buildSeoPdf, seoFonts, seoTpl } from "@/lib/seo-pdf-draw";
import { PdfGallery, SendPdf, downPdf, printPdf, useBuilt } from "@/components/seo/PdfKit";
import { pdfText } from "@/lib/seo-pdf-text";
import PdfPages from "@/components/ui/PdfPages";
import SelectMenu from "@/components/ui/SelectMenu";
import { useAutoPull } from "@/components/seo/ConnectBits";
import { Dots, Icon, PAGE, TickBox, clientHref, sCard, sH2, sInput, sLink, sPri, sSec, sSub, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";

type Pts = Record<string, Points | null>;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Los puntos de los dos mapas. Los que falten se leen una sola vez del reporte ya hecho de Local Falcon (no gasta créditos)
function usePoints(client: string, keys: string[]) {
  const [got, setGot] = useState<Pts>({}), asked = useRef(new Set<string>()), list = keys.join(",");
  useEffect(() => {
    const need = list.split(",").filter((k) => k && !asked.current.has(k)); if (!need.length) return; need.forEach((k) => asked.current.add(k));
    (async () => {
      const { data } = await createClient().rpc("seo_scan_points", { p_client: client, p_keys: need }), have = (data ?? {}) as Pts, miss = need.filter((k) => !have[k]);
      if (miss.length) Object.assign(have, (await fetch("/api/seo/scans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client, keys: miss }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null))?.points ?? {});
      setGot((o) => ({ ...o, ...Object.fromEntries(need.map((k) => [k, have[k] ?? null])) }));
    })();
  }, [client, list]);
  return { got, ready: keys.every((k) => k in got) };
}
// =====================================================================
// Paso M.5e · Reporte PDF del mes: qué incluye, mensaje, diseño, bajar, imprimir y mandar. A la derecha se ve el PDF de verdad.
// Las cuentas están en lib/seo-pdf.ts, el dibujo en lib/seo-pdf-draw.ts y los textos del PDF en lib/seo-pdf-text.ts.
// =====================================================================
export default function SeoPdf({ companyId, clients, d, link, brand }: { companyId: string; clients: { id: string; name: string }[]; d: RepData; link: string | null; brand: SeoBrand }) {
  const router = useRouter(), f = useSeoFmt(d.today), t = useCallback((k: string, v?: Record<string, string | number>) => f.t(`pdf.${k}`, v), [f]), id = d.rep.client;
  const [toast, say] = useSeoToast(), [month, setMonth] = useState(() => { const m = firstMonth(d.today), has = modelOf(d, m, {}, "es").has; return PARTS.slice(0, 3).some((p) => has[p]) ? m : monthsOf(d.today)[0]; });
  const [all, setAll] = useState<Record<string, PdfOpts>>(() => Object.fromEntries(Object.entries(d.rep.saved).map(([k, v]) => [k, v.opts]))), [win, setWin] = useState<"design" | "send" | null>(null), [sentNow, setSentNow] = useState<Record<string, string>>({});
  const o = useMemo(() => all[month] ?? {}, [all, month]), lang: Lang = o.lang ?? docLangOf(d.rep.who.language), off = useMemo(() => o.off ?? [], [o]), sentAt = sentNow[month] ?? d.rep.saved[month]?.sent_at ?? null;
  const st: SeoStyle = useMemo(() => { const own = o.tpl ? o : d.rep.style; return { tpl: seoTpl(own?.tpl).id, main: own?.c1 ?? "", detail: own?.c2 ?? "" }; }, [o, d]);
  const m = useMemo(() => modelOf(d, month, o, lang), [d, month, o, lang]), pts = usePoints(id, off.includes("map") || !m.map ? [] : [m.map.now.key, ...(m.map.was ? [m.map.was.key] : [])]), pdf = useBuilt(() => seoFonts().then((x) => buildSeoPdf(m, pts.got, st, brand, x, off)), JSON.stringify([m, st, off, brand, Object.keys(pts.got)]), pts.ready);
  const mon = (x: string) => fmtDate(x, f.tag, { month: "long" }), have = PARTS.filter((p) => m.has[p]), none = PARTS.filter((p) => !m.has[p]), any = have.some((p) => !off.includes(p)), file = pdfFileName(pdfText(lang).file, m.client.normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 50), month.slice(0, 7));

  // ---------- Guardar solo: un momento después del último cambio, y también al salirse ----------
  const wait = useRef<Record<string, { o: PdfOpts; timer: ReturnType<typeof setTimeout> }>>({});
  const flush = useCallback(async () => { const l = Object.entries(wait.current); wait.current = {}; const r = await Promise.all(l.map(([k, x]) => { clearTimeout(x.timer); return createClient().rpc("seo_pdf_save", { p_client: id, p_month: k, p: x.o }); })); if (r.some((x) => x.error)) say(t("saveFail")); }, [id, say, t]);
  const last = useRef(flush); last.current = flush;
  useEffect(() => { const go = () => { if (document.visibilityState === "hidden") last.current(); }; document.addEventListener("visibilitychange", go); return () => { document.removeEventListener("visibilitychange", go); last.current(); }; }, []);
  const set = (p: PdfOpts) => { const n: PdfOpts = { ...o, ...p }; setAll((x) => ({ ...x, [month]: n })); clearTimeout(wait.current[month]?.timer); wait.current[month] = { o: n, timer: setTimeout(() => last.current(), 800) }; };
  const flip = (p: Part) => set({ off: off.includes(p) ? off.filter((x) => x !== p) : [...off, p] });

  // Si llegan datos nuevos o se termina una tarea, el reporte se pone al día
  const soon = useRef<ReturnType<typeof setTimeout>>(), fresh = useCallback(() => { clearTimeout(soon.current); soon.current = setTimeout(() => router.refresh(), 400); }, [router]);
  useLive(["seo_sources", "seo_tasks"], fresh); useAutoPull(companyId, fresh); useEffect(() => () => clearTimeout(soon.current), []);

  const ok = Boolean(pdf.bytes && pdf.fresh && any);
  return (
    <div className={PAGE}>
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold tracking-tight">{t("title", { m: f.tag.startsWith("es") ? mon(month) : cap(mon(month)) })}</h1><p className="mt-0.5 text-[13px] text-[#55657a]">{sentAt ? t("sentOn", { day: f.stamp(sentAt).toLowerCase() }) : t("sub")}</p></div>
        <div className="flex flex-wrap gap-2.5 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
          <button type="button" onClick={() => setWin("design")} className={sSec}><Icon n="pencil" />{t("design")}</button>
          <button type="button" disabled={!ok} onClick={() => printPdf(pdf.bytes!, file)} className={sSec}><Icon n="file" />{t("print")}</button>
          <button type="button" disabled={!ok} onClick={() => downPdf(pdf.bytes!, file)} className={sSec}><Icon n="down" />{t("down")}</button>
          <button type="button" disabled={!ok || !d.rep.active} onClick={() => setWin("send")} className={sPri}><Icon n="send" />{t("sendTo")}</button></div>
      </header>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(300px,416px)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <section className={`${sCard} grid gap-3.5 px-5 py-[18px]`}>
            <SelectMenu value={id} ariaLabel={f.t("client")} options={clients.map((c) => ({ value: c.id, label: c.name }))} onChange={(c) => { if (c !== id) { flush(); router.push(`/dashboard/marketing/reports/pdf?client=${c}`); } }} />
            <SelectMenu value={month} ariaLabel={t("month")} options={monthsOf(d.today).map((x, i) => ({ value: x, label: i ? cap(mon(x)) : t("last28", { m: cap(mon(x)) }) }))} onChange={setMonth} />
            <Dots label={t("langQ")} value={lang} options={[{ value: "es" as Lang, label: t("es") }, { value: "en" as Lang, label: t("en") }]} onChange={(v) => set({ lang: v })} />
          </section>
          {have.length > 0 && <section className={`${sCard} px-5 pb-2 pt-[18px]`}><h2 className={`mb-2.5 ${sH2}`}>{t("what")}</h2>
            <ul>{have.map((p) => <li key={p} className="border-t border-[#edf1f3]"><div onClick={() => flip(p)} className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 text-[14px]"><span>{t(`part.${p}`)}</span><TickBox on={!off.includes(p)} onClick={() => flip(p)} label={t(`part.${p}`)} /></div>
              {p === "map" && !off.includes("map") && m.words.length > 1 && <div className="flex items-center gap-3 pb-3"><span className={`shrink-0 ${sSub}`}>{t("word")}</span><div className="min-w-0 flex-1"><SelectMenu size="sm" value={o.word && m.words.includes(o.word) ? o.word : ""} ariaLabel={t("word")} options={[{ value: "", label: t("auto") }, ...m.words.map((w) => ({ value: w, label: w }))]} onChange={(w) => set({ word: w || undefined })} /></div></div>}</li>)}</ul>
            {none.length > 0 && <p className={`border-t border-[#edf1f3] py-3 ${sSub}`}>{t("noData", { x: none.map((p) => t(`part.${p}`)).join(", ") })}</p>}</section>}
          {have.length > 0 && <section className={`${sCard} px-5 py-[18px]`}><h2 className={sH2}>{t("note")}</h2><p className={`mb-2.5 ${sSub}`}>{t("noteS")}</p>
            <textarea aria-label={t("note")} rows={4} maxLength={500} value={o.note?.[lang] ?? m.auto} onChange={(e) => set({ note: { ...o.note, [lang]: e.target.value } })} onBlur={() => { if (o.note?.[lang] !== undefined && !o.note[lang]!.trim()) set({ note: { ...o.note, [lang]: undefined } }); }} className={`${sInput} !h-auto resize-y py-3 !text-[14.5px] font-normal leading-relaxed max-sm:!text-[16px]`} />
            {o.note?.[lang] !== undefined && o.note[lang] !== m.auto && <button type="button" onClick={() => set({ note: { ...o.note, [lang]: undefined } })} className={`min-h-[40px] ${sLink}`}>{t("noteAuto")}</button>}</section>}
        </div>
        <div className="relative min-w-0" aria-busy={!pdf.fresh}>
          {!any ? <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><Icon n="file" size={40} color="#56708f" /><p className="mt-3 max-w-md text-[14px] text-[#55657a]">{t("empty")}</p><Link prefetch={false} href={clientHref(id, "data")} className={`mt-5 ${sPri}`}><Icon n="chart" />{t("goData")}</Link></section>
            : pdf.bad ? <p role="alert" className="py-16 text-center text-[14px] text-[#55657a]">{t("fail")} <button type="button" onClick={() => router.refresh()} className={sLink}>{f.t("msg.retry")}</button></p>
              : <><p role="status" className="sr-only">{pdf.fresh ? "" : t("building")}</p><PdfPages bytes={pdf.bytes} className="[&>img]:mx-0 [&>img]:max-w-[960px]" /></>}
        </div>
      </div>
      {win === "design" && <PdfGallery id={`${id}-${month}`} make={(x) => seoFonts().then((q) => buildSeoPdf(m, pts.got, x, brand, q, []))} st={st} title={t("designT")} onClose={() => setWin(null)} onUse={(x) => { set({ tpl: x.tpl, c1: x.main, c2: x.detail }); setWin(null); }} />}
      {win === "send" && pdf.bytes && <SendPdf who={d.rep.who} client={id} bytes={pdf.bytes} file={file} name={`r-${month}`} body={{ month, lang, note: m.note }} companyId={companyId} link={link} sentAt={sentAt} t={(k, v) => t(k, { m: mon(month), ...v })} f={f} hello={(n) => ({ es: `Hola ${n}, ya está tu reporte de ${fmtDate(month, "es-US", { month: "long" })}. Lo ves aquí, sin contraseña:`, en: `Hi ${n}, your ${fmtDate(month, "en-US", { month: "long" })} report is ready. See it here, no password:` })[lang]} say={say} before={flush} onSent={() => setSentNow((x) => ({ ...x, [month]: new Date().toISOString() }))} onClose={() => setWin(null)} />}
      {toast}
    </div>
  );
}

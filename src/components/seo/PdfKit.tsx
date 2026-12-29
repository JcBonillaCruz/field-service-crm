"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Lang, portalPath } from "@/lib/seo-portal";
import { SEO_TPLS, SeoStyle, seoBase } from "@/lib/seo-pdf-draw";
import DesignGallery from "@/components/ui/DesignGallery";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import PdfPages from "@/components/ui/PdfPages";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { Icon, sPri, sSec, useCopy, useSeoFmt } from "@/components/seo/SeoBits";

// =====================================================================
// Piezas que comparten el reporte del mes (M.5e) y la auditoría (M.5f3): armar, ver, bajar, imprimir, escoger diseño y mandar.
// =====================================================================
type T = (k: string, v?: Record<string, string | number>) => string;
// Arma el PDF de verdad. Si algo cambia mientras se arma, solo cuenta el último
export function useBuilt(make: () => Promise<Uint8Array>, key: string, ready: boolean) {
  const [out, setOut] = useState<{ key: string; bytes: Uint8Array } | null>(null), [bad, setBad] = useState(""), input = useRef(make); input.current = make;
  useEffect(() => {
    if (!ready) return; let on = true;
    const w = setTimeout(() => { input.current().then((bytes) => { if (on) { setOut({ key, bytes }); setBad(""); } }).catch((e) => { console.error("seo pdf:", e); if (on) setBad(key); }); }, 220);
    return () => { on = false; clearTimeout(w); };
  }, [key, ready]);
  return { bytes: out?.bytes ?? null, fresh: out?.key === key, bad: bad === key };
}
const blobOf = (bytes: Uint8Array, file: string) => URL.createObjectURL(new File([bytes as BlobPart], file, { type: "application/pdf" }));
export const downPdf = (bytes: Uint8Array, file: string) => { const a = document.createElement("a"), u = blobOf(bytes, file); a.href = u; a.download = file; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
// Celular: el navegador abre el PDF y desde ahí se imprime. Computadora: sale la ventana de imprimir aquí mismo
export const printPdf = (bytes: Uint8Array, file: string) => {
  const u = blobOf(bytes, file); setTimeout(() => URL.revokeObjectURL(u), 300000);
  if (window.matchMedia("(pointer: coarse)").matches || (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false) { if (!window.open(u, "_blank")) downPdf(bytes, file); return; }
  document.getElementById("seo-pdf-print")?.remove(); const x = document.createElement("iframe"); x.id = "seo-pdf-print"; x.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; x.src = u;
  x.onload = () => setTimeout(() => { try { x.contentWindow!.focus(); x.contentWindow!.print(); } catch { window.open(u, "_blank"); } }, 150); document.body.appendChild(x);
};

// ---------- Cambiar diseño: la misma galería de las facturas, con el documento de este cliente ----------
type Make = (st: SeoStyle) => Promise<Uint8Array>;
function Paper({ id, make, st, only }: { id: string; make: Make; st: SeoStyle; only?: number }) {
  const pdf = useBuilt(() => make(st), JSON.stringify([id, st]), true);
  return <PdfPages bytes={pdf.bytes} only={only} className={only ? "pointer-events-none [&>img]:rounded-none [&>img]:shadow-none [&>img]:ring-0" : ""} />;
}
export function PdfGallery({ id, make, st, title, onUse, onClose }: { id: string; make: Make; st: SeoStyle; title: string; onUse: (s: SeoStyle) => void; onClose: () => void }) {
  return (
    <PopLayer onClose={onClose} label={title} z={110} className="items-center justify-center bg-[#0b1f3a]/60 p-0 sm:p-5">
      <div className="h-full w-full max-w-[1400px] overflow-hidden bg-[#f6f8f9] shadow-[0_30px_80px_rgba(0,0,0,0.35)] sm:rounded-[24px]">
        <DesignGallery title={title} onClose={onClose} cats={[{ id: "premium", name: "Premium" }]} items={SEO_TPLS.map((x) => ({ id: x.id, name: x.name, cat: "premium" }))} current={st.tpl} busy="" base={seoBase} start={(k) => (k === st.tpl ? { main: st.main, detail: st.detail } : { main: "", detail: "" })}
          onUse={(k, c) => onUse({ tpl: k, main: c.main, detail: c.detail })} thumb={(k) => <Paper id={id} make={make} st={k === st.tpl ? st : { tpl: k, main: "", detail: "" }} only={1} />} paper={(k, c) => <Paper key={k} id={id} make={make} st={{ tpl: k, main: c.main, detail: c.detail }} />} />
      </div>
    </PopLayer>
  );
}

// ---------- Enviar ----------
export function SendPdf({ who, client, bytes, file, name, body, companyId, link, sentAt, t, f, hello, say, before, onSent, onClose, warn }: { who: { person: string; email: string | null; phone: string | null }; client: string; bytes: Uint8Array; file: string; name: string; body: { lang: Lang; note: string; month?: string; exam?: string }; companyId: string; link: string | null; sentAt: string | null; t: T; f: ReturnType<typeof useSeoFmt>; hello: (name: string) => string; say: (m: string) => void; before: () => Promise<void>; onSent: () => void; onClose: () => void; warn?: ReactNode }) {
  const tc = useTranslations("common"), copy = useCopy(say), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState<{ url: string; bad: boolean } | null>(null), was = useRef(sentAt), nowhere = !who.email && link === null;
  async function send() {
    setBusy(true); setErr("");
    const path = `${companyId}/${client}/${name}-${crypto.randomUUID()}.pdf`, [up] = await Promise.all([createClient().storage.from("seo-files").upload(path, new Blob([bytes as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf" }), before()]);
    const r = up.error ? null : ((await fetch("/api/seo/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client, ...body, path, name: file }) }).then((x) => x.json()).catch(() => null)) as { error?: string; sent?: boolean; token?: string | null; email?: string | null } | null);
    setBusy(false);
    if (!r || r.error) return setErr(t(`e.${["RECENT", "NOT_ACTIVE"].includes(r?.error ?? "") ? r!.error : "FAILED"}`));
    onSent(); if (r.sent) { say(t("okMail", { x: r.email ?? "" })); return onClose(); }
    if (!r.token) return setErr(t("e.FAILED"));
    setDone({ url: `${window.location.origin}${portalPath(r.token)}`, bad: Boolean(r.email) });
  }
  const text = `${hello(who.person.split(" ")[0])}\n${done?.url ?? ""}`;
  const digits = (who.phone ?? "").replace(/\D/g, ""), intl = digits.length === 10 ? `1${digits}` : digits, by = `${sSec} flex-1`;
  return (
    <FloatModal open onClose={onClose} label={t("sendT")} width={500}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><h2 className="min-w-0 flex-1 text-[18px] font-bold text-[#0b1f3a]">{done ? t("doneT") : t("sendT")}</h2><FloatClose onClick={onClose} label={tc("close")} /></div>
      <div className="bp-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[14px] leading-relaxed text-[#0b1f3a]">
        {done ? <><p>{t(done.bad ? "mailBad" : "okLink")}</p><p className="text-[#55657a]">{t("shareS")}</p></>
          : <><p className="break-words">{nowhere ? t("nowhere") : who.email ? t("byMail", { x: who.email }) : t("noMail")}</p>{who.email && link === null && <p className="text-[#55657a]">{t("linkOff")}</p>}{was.current && <p className="text-[#55657a]">{t("again", { day: f.stamp(was.current).toLowerCase() })}</p>}
            <p className="flex items-center gap-2.5 border-t border-[#edf1f3] pt-3 text-[13.5px]"><Icon n="file" size={20} color="#64748b" /><span className="min-w-0 break-all">{file}</span></p>{warn}</>}
        {err && <p role="alert" className="text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {done ? <><a href={`https://wa.me/${intl}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className={by}>WhatsApp</a><a href={`sms:${intl ? `+${intl}` : ""}?&body=${encodeURIComponent(text)}`} className={by}>{f.t("msg.sms")}</a><button type="button" onClick={() => copy(text)} className={by}><Icon n="copy" />{f.t("msg.copyText")}</button></>
          : <><button type="button" onClick={onClose} disabled={busy} className={`${sSec} max-sm:flex-1`}>{tc("cancel")}</button><button type="button" onClick={send} disabled={busy || nowhere} className={`${sPri} max-sm:flex-[1.5]`}>{busy ? t("sending") : t(who.email ? "send" : "putLink")}</button></>}
      </div>
    </FloatModal>
  );
}

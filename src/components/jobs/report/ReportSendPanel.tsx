"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { DocLang } from "@/lib/doc-lang";
import { ServiceReport, publishServiceReport, reportTextMessage, reportUrl } from "@/lib/service-report";

// =====================================================================
// Paso 7.7 · Mandar SOLO el reporte de servicio (sin la factura)
// Correo (elige entre los correos guardados del cliente), Text, WhatsApp o enlace para copiar.
// Cada envío guarda el PDF tal como se ve en la vista previa, con su enlace público (/report/<token>);
// el historial dice por dónde salió y si el cliente ya lo abrió.
// =====================================================================
type Contact = { value: string; label: string | null; primary: boolean };
const isEmail = (e: string) => /^\S+@\S+\.\S+$/.test(e);

function texts(lang: DocLang, v: { customer: string; company: string; number: string }) {
  const first = v.customer.split(/\s+/)[0] || v.customer;
  return lang === "es"
    ? { subject: `Reporte de servicio ${v.number} - ${v.company}`,
        body: `Hola ${first},\n\nGracias por confiar en ${v.company}. Le compartimos el reporte del servicio que realizamos, con lo que revisamos, lo que hicimos y las fotos.\n\n{link}\n\nTambién va el PDF adjunto.\n\nGracias,\n${v.company}` }
    : { subject: `Service report ${v.number} - ${v.company}`,
        body: `Hi ${first},\n\nThank you for choosing ${v.company}. Here is the report of the service we completed, with what we checked, what we did and the photos.\n\n{link}\n\nThe PDF is attached too.\n\nThank you,\n${v.company}` };
}

export default function ReportSendPanel({ report, jobId, customer, company, number, lang, onClose, onDone }: {
  report: ServiceReport; jobId: string; customer: string; company: string; number: string; lang: DocLang;
  onClose: () => void; onDone: (msg: string) => void;
}) {
  const t = useTranslations("srSend");
  const [emails, setEmails] = useState<Contact[]>([]);
  const [phones, setPhones] = useState<Contact[]>([]);
  const [to, setTo] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  // Un solo enlace por versión del reporte (si se manda por correo y luego por WhatsApp, es el mismo)
  const tokenRef = useRef<{ report: ServiceReport; token: string } | null>(null);

  useEffect(() => {
    const v = texts(lang, { customer, company, number });
    setSubject(v.subject); setBody(v.body);
  }, [lang, customer, company, number]);

  // Correos y teléfonos guardados del cliente del trabajo
  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = createClient();
      const { data: j } = await sb.from("jobs").select("customer_id").eq("id", jobId).maybeSingle();
      const cid = (j as { customer_id?: string | null } | null)?.customer_id;
      if (!cid) return;
      const [e, p] = await Promise.all([
        sb.from("customer_emails").select("email, label, is_primary").eq("customer_id", cid).order("position"),
        sb.from("customer_phones").select("number, label, is_primary").eq("customer_id", cid).order("position"),
      ]);
      if (!alive) return;
      const el = ((e.data ?? []) as { email: string; label: string | null; is_primary: boolean }[]).filter((x) => x.email).map((x) => ({ value: x.email.toLowerCase(), label: x.label, primary: x.is_primary }));
      const pl = ((p.data ?? []) as { number: string; label: string | null; is_primary: boolean }[]).filter((x) => x.number).map((x) => ({ value: x.number, label: x.label, primary: x.is_primary }));
      const uniq = Array.from(new Map(el.map((x) => [x.value, x])).values());
      setEmails(uniq); setPhones(pl);
      const main = uniq.find((x) => x.primary) ?? uniq[0];
      if (main) setTo([main.value]);
      const mp = pl.find((x) => x.primary) ?? pl[0];
      if (mp) setPhone(mp.value);
    })();
    return () => { alive = false; };
  }, [jobId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  async function token(channel: "email" | "sms" | "whatsapp" | "link" | "native") {
    if (tokenRef.current?.report === report) return tokenRef.current.token;
    const tok = await publishServiceReport(report, { channel });
    tokenRef.current = { report, token: tok };
    return tok;
  }

  const allTo = () => Array.from(new Set([...to, ...extra.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)]));
  async function sendEmail() {
    const list = allTo();
    if (!list.length) return setErr(t("eTo"));
    if (list.some((x) => !isEmail(x))) return setErr(t("eEmail"));
    if (!subject.trim()) return setErr(t("eSubject"));
    setBusy("email"); setErr("");
    try {
      const tok = await token("email");
      const res = await fetch("/api/jobs/report/send", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tok, to: list, subject, body, lang }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setBusy(""); return setErr(j.code === "too_large" ? t("eLarge") : j.code === "not_configured" ? t("eNoEmail") : (j.error || t("eSend"))); }
      setBusy(""); onDone(t("sentEmail", { to: list.join(", ") }));
    } catch { setBusy(""); setErr(t("eSend")); }
  }
  async function sendBy(channel: "sms" | "whatsapp" | "native") {
    setBusy(channel); setErr("");
    // En Safari, abrir otra app después de esperar puede bloquearse: se prepara la ventana antes
    const w = channel === "whatsapp" ? window.open("", "_blank") : null;
    try {
      const tok = await token(channel);
      const text = reportTextMessage(lang, { customer, company, number, url: reportUrl(tok) });
      const digits = phone.replace(/\D/g, "");
      const intl = digits.length === 10 ? `1${digits}` : digits;
      if (channel === "native" && navigator.share) { try { await navigator.share({ title: number, text }); } catch { /* cerró el menú */ } }
      else if (channel === "whatsapp") { const u = `https://wa.me/${intl}?text=${encodeURIComponent(text)}`; if (w) w.location.href = u; else window.open(u, "_blank"); }
      else window.location.href = `sms:${digits ? `+${intl}` : ""}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(text)}`;
      await createClient().rpc("service_report_mark_sent", { p_token: tok, p_sent_to: digits ? phone : null, p_channel: channel });
      setBusy(""); onDone(t("sentBy", { how: channel === "whatsapp" ? "WhatsApp" : channel === "sms" ? t("text") : t("share") }));
    } catch { w?.close(); setBusy(""); setErr(t("eLink")); }
  }
  async function copyLink() {
    setBusy("link"); setErr("");
    try {
      const tok = await token("link");
      await navigator.clipboard.writeText(reportUrl(tok)).catch(() => undefined);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { setErr(t("eLink")); }
    setBusy("");
  }
  async function openLink() {
    const w = window.open("", "_blank");
    try { const tok = await token("link"); if (w) w.location.href = reportUrl(tok); } catch { w?.close(); setErr(t("eLink")); }
  }

  const card = "rounded-2xl border border-slate-200 bg-white p-4";
  const pill = (on: boolean) => `inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors ${on ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;
  const input = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[14px] text-[#0b1f3a] outline-none focus:border-[#0f766e]";
  const round = "group/sh relative flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:-translate-y-1 active:scale-90 disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-[98] flex items-end justify-center bg-[#0b1f3a]/35 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t("title")} className="flex max-h-[92vh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-3xl bg-[#f4f6f9] shadow-2xl animate-[bp-pop-in_0.2s_ease-out] sm:rounded-3xl">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e9f7f4] text-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 20 4l-4 16-4-6.5zM12 13.5 20 4" /></svg></span>
          <div className="mr-auto min-w-0"><p className="truncate text-[15px] font-semibold text-[#0b1f3a]">{t("title")}</p><p className="truncate text-[12px] text-slate-500">{number} · {customer} · {lang === "es" ? "Español" : "English"}</p></div>
          <button type="button" onClick={onClose} aria-label={t("close")} className="group flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-[#fff1f2] hover:text-[#e11d48]">
            <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform duration-200 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className="px-1 text-[12.5px] text-slate-500">{t("hint")}</p>

          {/* Por correo */}
          <section className={card}>
            <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("byEmail")}</h3>
            {emails.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {emails.map((c) => (
                  <button key={c.value} type="button" onClick={() => setTo((l) => (l.includes(c.value) ? l.filter((x) => x !== c.value) : [...l, c.value]))} className={pill(to.includes(c.value))}>
                    <span className="truncate">{c.value}</span>{c.label && <span className="shrink-0 text-[11px] opacity-70">{c.label}</span>}
                  </button>
                ))}
              </div>
            )}
            <input value={extra} onChange={(e) => setExtra(e.target.value)} type="email" inputMode="email" placeholder={emails.length ? t("otherEmail") : t("emailPh")} className={`${input} mt-2`} />
            <input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label={t("subject")} className={`${input} mt-2 font-medium`} />
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} aria-label={t("message")} className={`${input} mt-2 resize-y leading-relaxed`} />
            <p className="mt-1 text-[11.5px] text-slate-400">{t("linkTag")}</p>
            <button type="button" onClick={sendEmail} disabled={Boolean(busy)} className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60">
              {busy === "email" ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16v12H4zM4 7l8 6 8-6" /></svg>}
              {t("sendEmail")}</button>
          </section>

          {/* Por mensaje o WhatsApp */}
          <section className={card}>
            <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("byText")}</h3>
            <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("phonePh")} className={`${input} mt-2`} />
            {phones.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {phones.map((c) => <button key={c.value} type="button" onClick={() => setPhone(c.value)} className={pill(phone === c.value)}>{c.value}{c.label && <span className="text-[11px] opacity-70">{c.label}</span>}</button>)}
              </div>
            )}
            <div className="mt-3 flex items-center justify-center gap-5">
              <button type="button" onClick={() => sendBy("sms")} disabled={Boolean(busy)} aria-label={t("text")} title={t("text")} className={`${round} bg-[#0f766e] text-white shadow-[0_6px_16px_rgba(15,118,110,0.3)]`}>
                <svg viewBox="0 0 24 24" className="h-6 w-6 transition-transform duration-300 group-hover/sh:-rotate-6 group-hover/sh:scale-110" fill="none" aria-hidden="true">
                  <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.4c-.5.4-1.3 0-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" fill="currentColor" />
                  <circle cx="8.5" cy="10" r="1.15" fill="#0f766e" /><circle cx="12" cy="10" r="1.15" fill="#0f766e" /><circle cx="15.5" cy="10" r="1.15" fill="#0f766e" /></svg>
              </button>
              <button type="button" onClick={() => sendBy("whatsapp")} disabled={Boolean(busy)} aria-label="WhatsApp" title="WhatsApp" className={`${round} bg-[#25d366] text-white shadow-[0_6px_16px_rgba(37,211,102,0.35)]`}>
                <svg viewBox="0 0 24 24" className="h-6 w-6 transition-transform duration-300 group-hover/sh:rotate-[8deg] group-hover/sh:scale-110" aria-hidden="true">
                  <path d="M12 2.4a9.6 9.6 0 0 0-8.3 14.4L2.4 21.6l4.9-1.3A9.6 9.6 0 1 0 12 2.4z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                  <path d="M8.7 7.3c.3-.3.8-.3 1 .1l1.1 1.6c.2.3.2.7-.1 1l-.6.6c.5 1.2 1.5 2.2 2.7 2.8l.6-.6c.3-.3.7-.3 1-.1l1.6 1.1c.4.2.4.7.1 1l-.6.7c-.6.6-1.5.8-2.3.5-2.4-.9-4.2-2.7-5.1-5.1-.3-.8-.1-1.7.5-2.3z" fill="currentColor" /></svg>
              </button>
              {typeof navigator !== "undefined" && "share" in navigator && (
                <button type="button" onClick={() => sendBy("native")} disabled={Boolean(busy)} aria-label={t("share")} title={t("share")} className={`${round} border border-slate-200 bg-white text-slate-600 shadow-sm hover:border-[#14a39a] hover:text-[#0f766e]`}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5v6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2v-6" /></svg>
                </button>
              )}
            </div>
          </section>

          {/* Enlace */}
          <section className={`${card} flex flex-wrap items-center gap-2`}>
            <span className="mr-auto min-w-0"><span className="block text-[14px] font-semibold text-[#0b1f3a]">{t("link")}</span><span className="block text-[12px] text-slate-500">{t("linkHint")}</span></span>
            <button type="button" onClick={copyLink} disabled={Boolean(busy)} className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-[#0f766e] hover:border-[#0f766e]">{copied ? t("copied") : t("copy")}</button>
            <button type="button" onClick={openLink} disabled={Boolean(busy)} className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-600 hover:border-slate-300">{t("open")}</button>
          </section>
          {err && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-[13.5px] text-red-700">{err}</p>}
        </div>
      </div>
    </div>
  );
}

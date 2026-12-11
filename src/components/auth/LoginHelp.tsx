"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/sales/SalesBits";
import { createClient } from "@/lib/supabase/client";

// =====================================================================
// Paso 6.22 · Ayuda en el inicio de sesión
//   · "¿Olvidaste tu contraseña?" → manda el enlace para crear una nueva (Supabase) → /set-password?reset=1
//   · "¿Problemas para entrar? Pide ayuda" → formulario que le llega por correo a soporte de BrightPro
//     (y queda guardado en la tabla support_requests aunque el correo falle)
// =====================================================================
const input = "w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[16px] placeholder:text-slate-400 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
const primary = "w-full whitespace-nowrap rounded-lg bg-[#0b1f3a] py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60";

export function ForgotPassword({ open, onClose, email: initial }: { open: boolean; onClose: () => void; email: string }) {
  const t = useTranslations("loginHelp");
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (open) { setEmail(initial); setSent(false); setErr(""); } }, [open, initial]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) return setErr(t("eEmail"));
    setBusy(true); setErr("");
    const next = encodeURIComponent("/set-password?reset=1");
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=${next}` });
    setBusy(false);
    if (error && /rate/i.test(error.message)) return setErr(t("eRate"));
    // Por seguridad no decimos si el correo existe o no: siempre "revisa tu correo"
    setSent(true);
  }

  return (
    <Modal open={open} onClose={onClose} title={t("forgotTitle")} width="max-w-md">
      {sent ? (
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#e9f7f4] text-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16v12H4zM4 7l8 6 8-6" /></svg>
          </span>
          <p className="mt-4 text-[15px] text-slate-700">{t.rich("forgotSent", { email, b: (c) => <b>{c}</b> })}</p>
          <p className="mt-2 text-[13.5px] text-slate-500">{t("forgotSpam")}</p>
          <button type="button" onClick={onClose} className={`${primary} mt-6`}>{t("ok")}</button>
        </div>
      ) : (
        <form onSubmit={send} noValidate>
          <p className="text-[14.5px] text-slate-600">{t("forgotSub")}</p>
          <input type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} placeholder={t("email")} className={`${input} mt-4`} aria-label={t("email")} />
          {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
          <button type="submit" disabled={busy} className={`${primary} mt-5`}>{busy ? t("sending") : t("sendLink")}</button>
        </form>
      )}
    </Modal>
  );
}

export function SupportRequest({ open, onClose, email: initial, problem }: { open: boolean; onClose: () => void; email: string; problem?: string }) {
  const t = useTranslations("loginHelp");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(initial);
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState("cantSignIn");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (open) { setEmail(initial); setDone(false); setErr(""); if (problem) setTopic(problem); } }, [open, initial, problem]);
  const topics = ["cantSignIn", "stuckLoading", "forgotPw", "noEmail", "other"];

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) return setErr(t("eEmail"));
    if (msg.trim().length < 5) return setErr(t("eMsg"));
    setBusy(true); setErr("");
    try {
      const nav = navigator as Navigator & { connection?: { effectiveType?: string } };
      const res = await fetch("/api/support", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(), email: email.trim(), phone: phone.trim(), topic, message: msg.trim(),
          device: { ua: navigator.userAgent, lang: navigator.language, online: navigator.onLine, net: nav.connection?.effectiveType ?? null, w: window.innerWidth, h: window.innerHeight, page: window.location.pathname },
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "x");
      setDone(true);
    } catch (e) {
      setErr((e as Error).message === "rate" ? t("eRate") : t("eSend"));
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("helpTitle")} width="max-w-md">
      {done ? (
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#e9f7f4] text-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </span>
          <p className="mt-4 text-[16px] font-semibold text-[#0b1f3a]">{t("doneTitle")}</p>
          <p className="mt-1 text-[14.5px] text-slate-600">{t.rich("doneSub", { email, b: (c) => <b>{c}</b> })}</p>
          <button type="button" onClick={onClose} className={`${primary} mt-6`}>{t("ok")}</button>
        </div>
      ) : (
        <form onSubmit={send} noValidate className="space-y-3">
          <p className="text-[14.5px] text-slate-600">{t("helpSub")}</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("whatHappens")}>
            {topics.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={topic === k} onClick={() => setTopic(k)}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[13.5px] transition-colors ${topic === k ? "border-[#14a39a] bg-[#e9f7f4] font-medium text-[#0b5e57]" : "border-slate-200 text-slate-600 hover:border-[#99e0d2]"}`}>
                {t(`t.${k}`)}
              </button>
            ))}
          </div>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={t("name")} aria-label={t("name")} className={input} />
          <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} autoComplete="email" placeholder={t("email")} aria-label={t("email")} className={input} />
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder={t("phone")} aria-label={t("phone")} className={input} />
          <textarea rows={4} value={msg} onChange={(e) => { setMsg(e.target.value); setErr(""); }} placeholder={t("msgPh")} aria-label={t("msg")} className={`${input} resize-none`} />
          <p className="text-[12.5px] text-slate-400">{t("deviceNote")}</p>
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <button type="submit" disabled={busy} className={primary}>{busy ? t("sending") : t("send")}</button>
        </form>
      )}
    </Modal>
  );
}

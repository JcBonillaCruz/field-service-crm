"use client";

import { useEffect, useState } from "react";
import AuthShell from "@/components/AuthShell";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import EyeToggle from "@/components/auth/EyeToggle";
import OtpBoxes from "@/components/auth/OtpBoxes";
import { hideSplash, showSplash } from "@/lib/splash";
import { ADMIN_SEEN_COOKIE } from "@/lib/supabase/admin-cookie";

const OTP_LENGTH = Number(process.env.NEXT_PUBLIC_OTP_LENGTH || 8);
const inputClass =
  "w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[16px] placeholder:text-slate-400 focus:bg-white focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
const primary = "w-full whitespace-nowrap rounded-lg bg-[#0b1f3a] py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#13294b] disabled:opacity-60";

// =====================================================================
// Paso 10.5c · Inicio de sesión del panel del superusuario (/admin).
// Su sesión vive en una cookie aparte: la cuenta de trabajo del mismo navegador sigue abierta.
// Contraseña → código del correo (siempre) → entra al panel.
// =====================================================================
export default function AdminLoginPage() {
  const t = useTranslations("auth");
  const tl = useTranslations("login");
  const ta = useTranslations("adminLogin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [step, setStep] = useState<"password" | "code">("password");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [wait, setWait] = useState(0);
  // Paso S.1: si el panel se cerró solo por no usarlo, se avisa
  useEffect(() => { if (new URLSearchParams(window.location.search).get("expired")) setInfo(ta("expired")); }, [ta]);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function sendPassword(e?: React.FormEvent, resend = false) {
    e?.preventDefault();
    if (!email.includes("@")) return setError(t("eEmailSignIn"));
    if (!password) return setError(t("ePassword"));
    setLoading(true); setError(""); setInfo("");
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, admin: true }) });
      const j = await res.json().catch(() => ({}));
      setLoading(false);
      if (j.needCode) {
        setStep("code"); setCode("");
        if (j.sent) { setWait(60); if (resend) setInfo(tl("resent")); } else setError(j.error === "wait" ? tl("eWait") : tl("eSend"));
        return;
      }
      setError(j.error === "notAdmin" ? ta("eNotAdmin") : j.error === "rate" ? tl("eRate") : j.error === "wrong" ? t("eWrong") : ta("eNetwork"));
    } catch { setLoading(false); setError(ta("eNetwork")); }
  }

  async function verify(e?: React.FormEvent, full?: string) {
    e?.preventDefault();
    if (loading) return;
    const token = (full ?? code).replace(/\D/g, "");
    if (token.length < OTP_LENGTH) return setError(tl("eCode"));
    setLoading(true); setError("");
    const { error: err } = await createClient({ admin: true }).auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: "email" });
    if (err) { setLoading(false); setCode(""); hideSplash(); return setError(/expired/i.test(err.message) ? tl("eCodeExpired") : tl("eCodeWrong")); }
    showSplash();
    document.cookie = `${ADMIN_SEEN_COOKIE}=${Date.now()}; path=/; max-age=86400; samesite=lax; secure`; // Paso S.1: empieza el reloj de inactividad
    window.location.assign("/admin");
  }

  return (
    <AuthShell>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="h-9 w-auto" />
      <span className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-[#0b1f3a] px-3 py-1 text-[12px] font-bold uppercase tracking-wide text-white">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /></svg>
        {ta("badge")}
      </span>
      {step === "code" ? (
        <form onSubmit={verify} noValidate className="mt-4">
          <h1 className="text-[1.6rem] font-semibold tracking-tight text-[#0b1f3a]">{tl("checkEmail")}</h1>
          <p className="mt-1.5 text-[15px] text-slate-500">{tl("newDeviceSub")} <b className="text-[#0b1f3a]">{email}</b></p>
          <div className="mt-6"><OtpBoxes length={OTP_LENGTH} value={code} label={tl("code")} autoFocus onChange={(v) => { setCode(v); setError(""); }} onComplete={(v) => verify(undefined, v)} /></div>
          {info && <p className="mt-3 text-sm text-[#0f766e]">{info}</p>}
          {error && <div role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</div>}
          <button type="submit" disabled={loading} className={`${primary} mt-4`}>{loading ? tl("checking") : tl("enter")}</button>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <button type="button" disabled={wait > 0 || loading} onClick={() => sendPassword(undefined, true)} className="font-medium text-[#0f766e] hover:underline disabled:text-slate-400 disabled:no-underline">
              {wait > 0 ? tl("resendIn", { s: `0:${String(wait).padStart(2, "0")}` }) : tl("resend")}
            </button>
            <button type="button" onClick={() => { setStep("password"); setError(""); setInfo(""); }} className="text-slate-500 hover:text-[#0b1f3a]">{tl("back")}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={sendPassword} noValidate className="mt-4 space-y-4">
          <div>
            <h1 className="text-[1.75rem] font-semibold tracking-tight text-[#0b1f3a]">{ta("title")}</h1>
            <p className="mt-1 text-slate-500">{ta("sub")}</p>
          </div>
          <input type="email" autoComplete="username" placeholder={t("email")} aria-label={t("email")} value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} className={inputClass} />
          <div className="relative">
            <input type={show ? "text" : "password"} autoComplete="current-password" placeholder={t("password")} aria-label={t("password")} value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }} className={`${inputClass} pr-12`} />
            <EyeToggle shown={show} onToggle={() => setShow(!show)} label={show ? t("hide") : t("show")} />
          </div>
          {info && !error && <div role="status" className="rounded-lg bg-[#fff7ed] px-3 py-2.5 text-sm text-[#9a3412]">{info}</div>}
          {error && <div role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</div>}
          <button type="submit" disabled={loading} className={primary}>{loading ? t("signingIn") : ta("go")}</button>
          <p className="text-[13px] leading-snug text-slate-500">{ta("note")}</p>
        </form>
      )}
    </AuthShell>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { hideSplash, showSplash } from "@/lib/splash";
import { createClient } from "@/lib/supabase/client";
import { useTranslations } from "next-intl";
import EyeToggle from "@/components/auth/EyeToggle";
import { ForgotPassword, SupportRequest } from "@/components/auth/LoginHelp";
import GoogleButton, { googleEnabled } from "@/components/auth/GoogleButton";
import { trustThisDevice } from "@/lib/device-client";
import { APP_VERSION } from "@/lib/version";
import OtpBoxes from "@/components/auth/OtpBoxes";

// Largo del código del correo (Supabase → Authentication → Email → "Email OTP length"). Hoy: 8.
const OTP_LENGTH = Number(process.env.NEXT_PUBLIC_OTP_LENGTH || 8);

const inputClass =
  "w-full rounded-lg border-[1.5px] border-[#a9b7c6] bg-[#f1f4f8] px-4 py-3 text-[16px] placeholder:text-[#526175] focus:bg-white focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
const primary = "w-full whitespace-nowrap rounded-lg bg-[#0b1f3a] py-3 text-[15.5px] font-bold [font-family:var(--font-auth)] text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60";

// =====================================================================
// Paso 6.23 · Inicio de sesión
//   · Contraseña → se revisa en el servidor. Equipo conocido: entra. Equipo nuevo/incógnito: código al correo.
//   · "Entrar sin contraseña" → código de 6 números al correo (también trae botón).
//   · "Continuar con Google" (solo si está configurado).
//   · Abajo: estado del sistema y versión.
// =====================================================================
type Step = "password" | "codeRequest" | "code";

export default function SignInPage() {
  const t = useTranslations("auth");
  const th = useTranslations("loginHelp");
  const tl = useTranslations("login");
  const [email, setEmail] = useState("");
  const [qs, setQs] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<Step>("password");
  const [why, setWhy] = useState<"newDevice" | "passwordless">("newDevice");
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [forgot, setForgot] = useState(false);
  const [help, setHelp] = useState(false);
  const [helpTopic, setHelpTopic] = useState<string | undefined>();
  const [fails, setFails] = useState(0);

  const nextUrl = () => {
    const n = new URLSearchParams(window.location.search).get("next");
    return n && n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
  };

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setQs(window.location.search);
    if (p.get("email")) setEmail(p.get("email") as string);
    if (p.get("help")) { setHelp(true); setHelpTopic("stuckLoading"); }
    if (p.get("forgot")) setForgot(true);
    if (p.get("code")) setStep("codeRequest");
    // Enlace de correo vencido o ya usado (antes regresaba aquí sin decir nada)
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (p.get("error") === "confirmation" || h.get("error_code")) setError(tl("linkExpired"));
  }, [tl]);

  // Cuenta regresiva para "Mandar otro código"
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const fail = (m: string) => { setLoading(false); hideSplash(); setFails((n) => n + 1); setError(m); };

  // ---- 1) Contraseña ----
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) return setError(t("eEmailSignIn"));
    if (!password) return setError(t("ePassword"));
    setLoading(true); setError(""); setInfo("");
    const ctl = new AbortController(); const id = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }), signal: ctl.signal });
      const j = await res.json().catch(() => ({}));
      clearTimeout(id);
      if (j.ok) { showSplash(); window.location.assign(nextUrl()); return; }
      if (j.needCode) {
        setLoading(false); setWhy("newDevice"); setStep("code"); setCode("");
        if (j.sent) setWait(60); else setError(j.error === "wait" ? tl("eWait") : tl("eSend"));
        return;
      }
      if (j.error === "confirm") return fail(t("eConfirm"));
      if (j.error === "rate") return fail(tl("eRate"));
      if (j.error === "wrong") return fail(t("eWrong"));
      if (j.error === "panelOnly") return fail(t("ePanelOnly")); // Paso S.1
      return fail(th("eNetwork"));
    } catch { clearTimeout(id); return fail(th("eNetwork")); }
  }

  // ---- 2) Mandar código (entrar sin contraseña, o reenviar) ----
  async function sendCode(fromRequest = false) {
    if (!email.includes("@")) return setError(t("eEmailSignIn"));
    setLoading(true); setError(""); setInfo("");
    const { error: err } = await createClient().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false } });
    setLoading(false);
    if (err) {
      if (/rate|seconds|security purposes/i.test(err.message)) { setWait(60); return setError(tl("eWait")); }
      // Por seguridad no decimos si el correo existe: seguimos igual
    }
    if (fromRequest) { setWhy("passwordless"); setStep("code"); setCode(""); }
    else setInfo(tl("resent"));
    setWait(60);
  }

  // ---- 3) Confirmar el código ----
  async function verify(e?: React.FormEvent, full?: string) {
    e?.preventDefault();
    if (loading) return;
    const token = (full ?? code).replace(/\D/g, "");
    if (token.length < OTP_LENGTH) return setError(tl("eCode"));
    setLoading(true); setError("");
    const { error: err } = await createClient().auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: "email" });
    if (err) { setLoading(false); setFails((n) => n + 1); setCode(""); return setError(/expired/i.test(err.message) ? tl("eCodeExpired") : tl("eCodeWrong")); }
    showSplash();
    await trustThisDevice();
    window.location.assign(nextUrl());
  }

  const onGoogleStart = useCallback(() => { setError(""); showSplash(); }, []);
  const onGoogleError = useCallback(() => { hideSplash(); setError(tl("eGoogle")); }, [tl]);

  const helpLink = fails >= 2 && (
    <> {" "}<button type="button" onClick={() => { setHelpTopic("cantSignIn"); setHelp(true); }} className="font-semibold underline">{th("askHelp")}</button></>
  );
  const errorBox = error && (
    <div role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}
      {/* El aviso de enlace vencido trae dónde pedir otro */}
      {error === tl("linkExpired") && <button type="button" onClick={() => { setStep("codeRequest"); setError(""); }} className="mt-2 flex h-11 w-full items-center justify-center rounded-lg bg-white text-[14.5px] font-semibold text-[#0f766e] ring-1 ring-[#0f766e]/30 transition-colors hover:bg-[#e9f7f4]">{tl("linkNew")}</button>}
      {helpLink}</div>
  );
  // Paso 6.24: ayuda y versión van en la esquina (abajo a la derecha), así la tarjeta queda corta
  const corner = (
    <>
      <button type="button" onClick={() => { setHelpTopic(undefined); setHelp(true); }}
        className="group flex items-center gap-1.5 font-medium text-[#3f4f63] transition-colors hover:text-[#0f766e]">
        <svg viewBox="0 0 24 24" className="h-4 w-4 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></svg>
        {th("getHelp")}
      </button>
      <span>{tl("version", { v: APP_VERSION })}</span>
    </>
  );

  return (
    <AuthShell corner={corner}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="h-9 w-auto" />

      {step === "code" ? (
        <form onSubmit={verify} noValidate className="mt-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#e9f7f4] text-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16v12H4zM4 7l8 6 8-6" /></svg>
          </span>
          <h1 className="mt-4 text-[1.6rem] font-semibold tracking-tight text-[#0b1f3a]">{tl("checkEmail")}</h1>
          <p className="mt-1.5 text-[15px] text-slate-500">
            {why === "newDevice" ? tl("newDeviceSub") : tl("codeSub")} <b className="text-[#0b1f3a]">{email}</b>
          </p>
          <div className="mt-6">
            <OtpBoxes length={OTP_LENGTH} value={code} label={tl("code")} autoFocus
              onChange={(v) => { setCode(v); setError(""); }} onComplete={(v) => verify(undefined, v)} />
          </div>
          <p className="mt-2.5 text-[13px] text-slate-500">{tl("orButton")}</p>
          {info && <p className="mt-3 text-sm text-[#0f766e]">{info}</p>}
          <div className="mt-4">{errorBox}</div>
          <button type="submit" disabled={loading} className={`${primary} mt-4`}>{loading ? tl("checking") : tl("enter")}</button>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <button type="button" disabled={wait > 0 || loading} onClick={() => sendCode(false)}
              className="font-medium text-[#0f766e] hover:underline disabled:text-slate-400 disabled:no-underline">
              {wait > 0 ? tl("resendIn", { s: `0:${String(wait).padStart(2, "0")}` }) : tl("resend")}
            </button>
            <button type="button" onClick={() => { setStep("password"); setError(""); setInfo(""); }} className="text-slate-500 hover:text-[#0b1f3a]">{tl("back")}</button>
          </div>
        </form>
      ) : step === "codeRequest" ? (
        <form onSubmit={(e) => { e.preventDefault(); sendCode(true); }} noValidate className="mt-8">
          <h1 className="text-[1.75rem] font-semibold tracking-tight text-[#0b1f3a]">{tl("noPwTitle")}</h1>
          <p className="mt-1 text-slate-500">{tl("noPwSub")}</p>
          <input type="email" autoComplete="email" placeholder={t("email")} aria-label={t("email")} value={email}
            onChange={(e) => { setEmail(e.target.value); setError(""); }} className={`${inputClass} mt-7`} />
          <div className="mt-4">{errorBox}</div>
          <button type="submit" disabled={loading || wait > 0} className={`${primary} mt-4`}>{loading ? th("sending") : wait > 0 ? tl("resendIn", { s: `0:${String(wait).padStart(2, "0")}` }) : tl("sendCode")}</button>
          <button type="button" onClick={() => { setStep("password"); setError(""); }} className="mt-4 text-sm text-slate-500 hover:text-[#0b1f3a]">{tl("usePassword")}</button>
        </form>
      ) : (
        <>
          <h1 className="mt-7 text-[1.875rem] font-bold text-[#0b1f3a] tracking-tight">{t("signIn")}</h1>
          <p className="mt-1 font-bold [font-family:var(--font-auth)] text-[#3f4f63]">{t("signInSub")}</p>

          {googleEnabled && (
            <>
              <div className="mt-7"><GoogleButton next="/dashboard" onStart={onGoogleStart} onError={onGoogleError} /></div>
              <div className="my-5 flex items-center gap-3 text-[12.5px] text-slate-400"><span className="h-px flex-1 bg-slate-200" />{tl("orEmail")}<span className="h-px flex-1 bg-slate-200" /></div>
            </>
          )}

          <form onSubmit={handleSubmit} noValidate className={`${googleEnabled ? "" : "mt-7"} space-y-4`}>
            <div>
              <label htmlFor="email" className="sr-only">{t("email")}</label>
              <input id="email" type="email" autoComplete="email" placeholder={t("email")} value={email}
                onChange={(e) => { setEmail(e.target.value); setError(""); }} className={inputClass} />
            </div>
            <div className="relative">
              <label htmlFor="password" className="sr-only">{t("password")}</label>
              <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder={t("password")}
                value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} className={`${inputClass} pr-12`} />
              <EyeToggle shown={showPassword} onToggle={() => setShowPassword(!showPassword)} label={showPassword ? t("hide") : t("show")} />
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setForgot(true)} className="text-sm font-medium text-[#0f766e] hover:underline">{t("forgot")}</button>
            </div>
            {errorBox}
            <button type="submit" disabled={loading} className={primary}>{loading ? t("signingIn") : t("signIn")}</button>
          </form>

          <button type="button" onClick={() => { setStep("codeRequest"); setError(""); }}
            className="group mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg py-2 text-[14px] font-medium text-[#0f766e] transition-colors hover:bg-[#e9f7f4]">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] transition-transform group-hover:-translate-y-0.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16v12H4zM4 7l8 6 8-6" /></svg>
            {tl("noPwLink")}
          </button>

          <p className="mt-4 text-sm text-[#3f4f63]">
            {t("noAccount")}{" "}
            <Link prefetch={false} href={`/signup${qs}`} className="font-semibold text-[#0f766e] hover:underline">{t("signUpNow")}</Link>
          </p>
        </>
      )}

      <ForgotPassword open={forgot} onClose={() => setForgot(false)} email={email} />
      <SupportRequest open={help} onClose={() => setHelp(false)} email={email} problem={helpTopic} />
    </AuthShell>
  );
}

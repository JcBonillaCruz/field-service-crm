"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { hideSplash, showSplash } from "@/lib/splash";
import { createClient } from "@/lib/supabase/client";
import { useTranslations } from "next-intl";
import { ForgotPassword, SupportRequest } from "@/components/auth/LoginHelp";

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[15px] placeholder:text-slate-400 focus:bg-white focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";

export default function SignInPage() {
  const t = useTranslations("auth");
  const th = useTranslations("loginHelp");
  const [email, setEmail] = useState("");
  // Invitaciones: /?next=/join/… → después de entrar, regresa a la invitación
  const [qs, setQs] = useState("");
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setQs(window.location.search);
    if (p.get("email")) setEmail(p.get("email") as string);
    // Paso 6.22: desde la pantalla de "está tardando" (?help=1) se abre la ayuda directo
    if (p.get("help")) { setHelp(true); setHelpTopic("stuckLoading"); }
  }, []);
  const [forgot, setForgot] = useState(false);
  const [help, setHelp] = useState(false);
  const [helpTopic, setHelpTopic] = useState<string | undefined>();
  const [fails, setFails] = useState(0);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) return setError(t("eEmailSignIn"));
    if (!password) return setError(t("ePassword"));

    setLoading(true);
    setError("");
    showSplash(); // la bienvenida de BrightPro sale SOLO aquí, después de escribir tus datos
    const supabase = createClient();
    // Paso 6.22: si internet no responde en 20 s, se avisa (antes se quedaba cargando para siempre)
    const slow = new Promise<{ error: { message: string } }>((r) => setTimeout(() => r({ error: { message: "__timeout" } }), 20000));
    const { error } = await Promise.race([supabase.auth.signInWithPassword({ email, password }), slow]);

    if (error) {
      setLoading(false);
      hideSplash();
      setFails((n) => n + 1);
      if (error.message === "__timeout" || /fetch|network|load failed/i.test(error.message)) return setError(th("eNetwork"));
      if (error.message.toLowerCase().includes("email not confirmed")) {
        return setError(t("eConfirm"));
      }
      return setError(t("eWrong"));
    }
    const next = new URLSearchParams(window.location.search).get("next");
    // Carga completa del panel (más segura que la navegación interna cuando el internet está lento)
    window.location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
  }

  return (
    <AuthShell>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="h-9 w-auto" />

      <h1 className="mt-8 text-[1.75rem] font-semibold text-[#0b1f3a] tracking-tight">{t("signIn")}</h1>
      <p className="mt-1 text-slate-500">{t("signInSub")}</p>

      <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-4">
        <div>
          <label htmlFor="email" className="sr-only">{t("email")}</label>
          <input id="email" type="email" autoComplete="email" placeholder={t("email")} value={email}
            onChange={(e) => { setEmail(e.target.value); setError(""); }} className={inputClass} />
        </div>

        <div className="relative">
          <label htmlFor="password" className="sr-only">{t("password")}</label>
          <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder={t("password")}
            value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} className={`${inputClass} pr-16`} />
          <button type="button" onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-500 hover:text-slate-800">
            {showPassword ? t("hide") : t("show")}
          </button>
        </div>

        <div className="flex justify-end">
          <button type="button" onClick={() => setForgot(true)} className="text-sm font-medium text-[#0f766e] hover:underline">{t("forgot")}</button>
        </div>

        {error && (
          <div role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">
            {error}
            {fails >= 2 && <> {" "}<button type="button" onClick={() => { setHelpTopic("cantSignIn"); setHelp(true); }} className="font-semibold underline">{th("askHelp")}</button></>}
          </div>
        )}

        <button type="submit" disabled={loading}
          className="w-full rounded-lg bg-[#0f766e] py-3 text-[15px] font-semibold text-white hover:bg-[#0c5f59] transition-colors disabled:opacity-60">
          {loading ? t("signingIn") : t("signIn")}
        </button>
      </form>

      <p className="mt-8 text-sm text-slate-600">
        {t("noAccount")}{" "}
        <Link prefetch={false} href={`/signup${qs}`} className="font-semibold text-[#0f766e] hover:underline">{t("signUpNow")}</Link>
      </p>
      {/* Paso 6.22: ayuda siempre visible, para quien no puede entrar */}
      <button type="button" onClick={() => { setHelpTopic(undefined); setHelp(true); }}
        className="group mt-4 flex items-center gap-2 text-sm text-slate-500 transition-colors hover:text-[#0f766e]">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] transition-transform group-hover:scale-110" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></svg>
        {th("trouble")} <span className="font-semibold text-[#0f766e]">{th("getHelp")}</span>
      </button>
      <ForgotPassword open={forgot} onClose={() => setForgot(false)} email={email} />
      <SupportRequest open={help} onClose={() => setHelp(false)} email={email} problem={helpTopic} />
    </AuthShell>
  );
}

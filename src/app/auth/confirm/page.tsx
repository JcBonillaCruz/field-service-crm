"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import AuthShell from "@/components/AuthShell";
import { createClient } from "@/lib/supabase/client";
import { trustThisDevice } from "@/lib/device-client";

// =====================================================================
// Paso 6.23 · Enlaces de los correos (recuperar contraseña y entrar con el botón del código).
// El enlace trae token_hash: sirve en CUALQUIER navegador o celular (el anterior solo servía
// en el mismo navegador donde se pidió). No se usa al abrir la página: hay que tocar "Continuar",
// así los antivirus de correo que "abren" los enlaces no lo gastan antes que el cliente.
// =====================================================================
type OtpType = "recovery" | "email" | "magiclink" | "signup" | "invite" | "email_change";

export default function ConfirmPage() {
  const t = useTranslations("confirm");
  const [p, setP] = useState<{ hash: string; type: OtpType; next: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const type = (q.get("type") || "email") as OtpType;
    const n = q.get("next");
    const next = n && n.startsWith("/") && !n.startsWith("//") ? n : type === "recovery" ? "/set-password?reset=1" : "/dashboard";
    setP({ hash: q.get("token_hash") || "", type, next });
  }, []);

  const ran = useRef(false);
  const go = useCallback(async () => {
    if (!p?.hash) return setErr(t("bad"));
    if (ran.current) return;
    ran.current = true;
    setBusy(true); setErr("");
    const sb = createClient();
    const { error } = await sb.auth.verifyOtp({ token_hash: p.hash, type: p.type });
    // Registro: si ya se había confirmado en este navegador (dio clic dos veces), la cuenta está abierta y entra directo
    if (error && p.type === "signup" && (await sb.auth.getSession()).data.session) return window.location.assign(p.next);
    if (error) { ran.current = false; setBusy(false); return setErr(/expired|invalid/i.test(error.message) ? t("expired") : t("bad")); }
    // El correo se confirmó desde este navegador: queda como equipo de confianza
    await trustThisDevice();
    window.location.assign(p.next);
  }, [p, t]);

  // Registro: entra solo en cuanto hay una persona (mueve el mouse, toca o usa el teclado).
  // Los revisores automáticos de correo abren la página pero no hacen nada de eso, así no gastan el enlace.
  const signup = p?.type === "signup";
  useEffect(() => {
    if (!signup || !p?.hash) return;
    const ev = ["pointermove", "pointerdown", "touchstart", "keydown", "wheel"] as const;
    const on = (e: Event) => { if (e.isTrusted) { off(); go(); } };
    const off = () => ev.forEach((x) => window.removeEventListener(x, on));
    ev.forEach((x) => window.addEventListener(x, on, { passive: true }));
    return off;
  }, [signup, p, go]);

  const recovery = p?.type === "recovery";
  return (
    <AuthShell>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="h-9 w-auto" />
      <h1 className="mt-8 text-[1.6rem] font-semibold tracking-tight text-[#0b1f3a]">{recovery ? t("titleReset") : signup && !err ? t("titleSignup") : t("titleLogin")}</h1>
      {!(signup && err) && <p className="mt-2 text-[15px] text-slate-500">{recovery ? t("subReset") : signup ? t("subSignup") : t("subLogin")}</p>}
      {err ? (
        <div role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-[14.5px] text-red-700">
          {signup && err === t("expired") ? t("usedSignup") : err}
          <a href={recovery ? "/?forgot=1" : "/?code=1"} className="mt-2 block font-semibold underline">{recovery ? t("newLink") : signup ? t("enterCode") : t("newCode")}</a>
          {signup && <a href="/signup" className="mt-2 block font-semibold underline">{t("signupAgain")}</a>}
        </div>
      ) : (
        <button type="button" onClick={go} disabled={busy || !p}
          className="mt-7 w-full rounded-lg bg-[#0b1f3a] py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60">
          {busy ? t("checking") : t("continue")}
        </button>
      )}
      <a href="/" className="mt-5 block text-center text-sm text-slate-500 hover:text-[#0f766e]">{t("back")}</a>
    </AuthShell>
  );
}

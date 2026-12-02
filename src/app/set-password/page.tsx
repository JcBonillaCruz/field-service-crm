"use client";

import { useEffect, useState } from "react";
import AuthShell from "@/components/AuthShell";
import { createClient } from "@/lib/supabase/client";
import { useTranslations } from "next-intl";

// Primera vez que entra alguien con la contraseña temporal que le dio el dueño: crea la suya (el dueño ya no la sabe)
export default function SetPasswordPage() {
  const t = useTranslations("auth");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Paso 6.22: también se usa al recuperar la contraseña (?reset=1, desde el enlace del correo)
  const [reset, setReset] = useState(false);
  useEffect(() => { setReset(new URLSearchParams(window.location.search).has("reset")); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setError(t("eMin8"));
    if (!reset && /^bright-\d{4}-/i.test(pw)) return setError(t("eTemp"));
    if (pw !== pw2) return setError(t("eMatch"));
    setBusy(true); setError("");
    const { error: err } = await createClient().auth.updateUser({ password: pw, data: { must_change_password: false } });
    setBusy(false);
    if (err) return setError(err.message.includes("different") ? (reset ? t("eSamePw") : t("eDifferent")) : t("eSave"));
    window.location.assign("/dashboard");
  }

  const input = "w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[15px] focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
  return (
    <AuthShell>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="h-9 w-auto" />
      <form onSubmit={submit} noValidate className="mt-10">
        <h1 className="text-[26px] font-semibold text-[#0b1f3a]">{reset ? t("resetTitle") : t("setTitle")}</h1>
        <p className="mt-2 text-[15px] text-slate-500">{reset ? t("resetSub") : t("setSub")}</p>
        <label className="mt-7 block text-sm font-medium text-slate-700">{t("newPw")}
          <input type={show ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => { setPw(e.target.value); setError(""); }} className={`${input} mt-1.5`} />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">{t("repeatPw")}
          <input type={show ? "text" : "password"} autoComplete="new-password" value={pw2} onChange={(e) => { setPw2(e.target.value); setError(""); }} className={`${input} mt-1.5`} />
        </label>
        <label className="mt-3 flex items-center gap-2 text-[14px] text-slate-600"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="accent-[#0f766e]" /> {t("showPw")}</label>
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy} className="mt-6 w-full rounded-lg bg-[#0f766e] py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-60">{busy ? t("saving") : t("saveContinue")}</button>
      </form>
    </AuthShell>
  );
}

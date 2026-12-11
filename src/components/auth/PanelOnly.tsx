"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";

// =====================================================================
// Paso S.1 (seguridad) · La cuenta del panel de BrightPro (superusuario sin empresas) no usa la app normal.
// Si llega aquí (por ejemplo entrando con código), se cierra esa sesión de la app normal en este aparato
// y se ofrece: entrar al panel (con su propio inicio de sesión) o entrar con otra cuenta.
// =====================================================================
export default function PanelOnly() {
  const t = useTranslations("panelOnly");
  const [done, setDone] = useState(false);
  useEffect(() => { createClient().auth.signOut({ scope: "local" }).catch(() => null).finally(() => setDone(true)); }, []);
  return (
    <div data-bp-ready className="flex min-h-[100dvh] items-center justify-center bg-[#f6f7f9] p-5">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="mx-auto h-8 w-auto" />
        <h1 className="mt-5 text-[18px] font-semibold text-[#0b1f3a]">{t("title")}</h1>
        <p className="mt-1.5 text-[14px] text-slate-500">{t("text")}</p>
        <div className="mt-5 flex flex-col gap-2">
          <a href="/admin-login" aria-disabled={!done} className="rounded-lg bg-[#0b1f3a] py-2.5 text-[14.5px] font-semibold text-white hover:bg-[#152b4d]">{t("panel")}</a>
          <a href="/" aria-disabled={!done} className="rounded-lg border border-slate-200 py-2.5 text-[14.5px] font-semibold text-slate-700 hover:bg-slate-50">{t("other")}</a>
        </div>
      </div>
    </div>
  );
}

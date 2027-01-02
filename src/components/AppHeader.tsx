"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import CompanySwitcher from "@/components/CompanySwitcher";
import TopSearch from "@/components/TopSearch";
import LanguagePicker from "@/components/LanguagePicker";
import NotificationsBell from "@/components/NotificationsBell";
import HelpHost, { HelpButton } from "@/components/help/HelpHost";
import RecentMenu from "@/components/RecentMenu";
import CreateCompanyForm from "@/components/CreateCompanyForm";
import NewCompanyTerms from "@/components/billing/NewCompanyTerms";
import { CompanySummary, CurrentUser } from "@/lib/types";
import { useSwitchCompany } from "@/components/useSwitchCompany";
import type { Access } from "@/lib/billing";
import HeaderPlan, { PayInfo } from "@/components/billing/HeaderPlan";
import { OnNavyCtx } from "@/components/header-tone";
import { ThemeSwitch, useTheme } from "@/components/theme";
import { isDark } from "@/lib/theme";


export default function AppHeader({
  user, companies, currentId, onMenu, onOpenProfile, access = null, pay = null, isAdmin = false,
}: {
  access?: Access | null;
  pay?: PayInfo | null;
  isAdmin?: boolean;
  user: CurrentUser;
  companies: CompanySummary[];
  currentId: string | null;
  onMenu?: () => void;
  onOpenProfile?: () => void;
}) {
  const t = useTranslations("shell");
  const navy = isDark(useTheme().theme);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (!creating) return;
    const onKey = (e: KeyboardEvent) => { if (creating && e.key === "Escape") setCreating(false); };
    document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey);
  }, [creating]);

  const current = companies.find((c) => c.id === currentId) ?? null;

  const switchTo = useSwitchCompany(companies, currentId);

  return (
    <>
      {/* Paso M.1b: los colores de la barra salen del tema (Claro = celeste gris; Oscuro = gris azulado con letras claras) */}
      <OnNavyCtx.Provider value={navy}>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[var(--top-line)] bg-[var(--top)] px-3 sm:px-6">
        {/* Esquina redonda donde se unen la barra y el menú (computadora) */}
        <span aria-hidden="true" className="bp-corner hidden lg:block" />
        {/* Hamburguesa (celular) */}
        <button type="button" onClick={onMenu} aria-label={t("openMenu")} className={`shrink-0 rounded-lg p-2 lg:hidden ${navy ? "text-white hover:bg-white/10" : "text-slate-600 hover:bg-white/70"}`}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>

        {/* ===== Celular: compañía (centro) + campana (derecha) ===== */}
        <div className="flex min-w-0 flex-1 items-center lg:hidden">
          <CompanySwitcher companies={companies} currentId={currentId} userId={user.id} onSwitch={switchTo} onNewCompany={() => setCreating(true)} />
        </div>
        <div className="flex shrink-0 items-center gap-2 lg:hidden"><HelpButton /><NotificationsBell /></div>

        {/* ===== Escritorio: barra completa ===== */}
        <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
          <RecentMenu />
          {current?.role !== "technician" && <TopSearch />}
          {/* Aviso de prueba o plan terminado (lo pone ReadOnlyGate) */}
          <div id="bp-plan-slot" className="shrink-0 empty:hidden" />

          <div className="ml-auto flex items-center gap-1">
            <ThemeSwitch className="bp-theme-top mr-2" />
            {isAdmin && (
              <Link prefetch={false} href="/admin" className={`mr-1 whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-semibold ${navy ? "border-white/20 bg-white/10 text-white hover:bg-white/20" : "border-[#0b1f3a]/15 bg-white text-[#0b1f3a] hover:border-[#0b1f3a]/40"}`}>{t("adminPanel")}</Link>
            )}
            {access && pay && current && <HeaderPlan access={access} pay={pay} canPay={current.role === "owner" || current.role === "manager"} company={current.name} />}

            <CompanySwitcher companies={companies} currentId={currentId} userId={user.id} onSwitch={switchTo} onNewCompany={() => setCreating(true)} />
            {/* Paso 6.3d: en lugar del "+", el idioma siempre a la vista */}
            <LanguagePicker compact />
            <HelpButton />
            <NotificationsBell />

            <Link prefetch={false} href="/dashboard/settings" aria-label={t("settings")} title={t("allSettings")} className={`group flex h-10 w-10 items-center justify-center rounded-lg ${navy ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-white/70 hover:text-[#0f766e]"}`}>
              <span className="transition-transform duration-500 group-hover:rotate-90"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg></span>
            </Link>

            {/* Paso 6.3: se quitó el ícono de 9 puntos — las apps están en el menú izquierdo */}
            <button type="button" onClick={onOpenProfile} aria-label={t("openProfile")} className="shrink-0 rounded-full">
              <Avatar name={user.fullName || user.email} url={user.avatarUrl} seed={user.id} size={36} />
            </button>
          </div>
        </div>
      </header>
      </OnNavyCtx.Provider>

      <HelpHost />

      {/* New company dialog */}
      {creating && (
        <div className="fixed inset-0 z-[70] overflow-y-auto">
          <button type="button" aria-label={t("close")} onClick={() => setCreating(false)} className="fixed inset-0 bg-slate-900/30" />
          <div className="relative flex min-h-full items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="new-company-title" className="relative w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl sm:p-10 animate-[bp-fade_0.2s_ease-out]">
            <button type="button" onClick={() => setCreating(false)} aria-label={t("close")} className="group/x absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600">
              <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-300 group-hover/x:rotate-90" fill="currentColor"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
            </button>
            <h2 id="new-company-title" className="text-xl font-semibold text-[#0b1f3a]">{t("newCompany")}</h2>
            <p className="mt-1 mb-6 text-sm text-slate-500">{t("newCompanyHint")}</p>
            <NewCompanyTerms />
            <CreateCompanyForm onDone={() => setCreating(false)} onCancel={() => setCreating(false)} />
          </div>
          </div>
        </div>
      )}
    </>
  );
}

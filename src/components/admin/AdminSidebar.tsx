"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";
import AdminSignOut from "@/components/admin/AdminSignOut";
import SettingsWindow from "@/components/admin/SettingsWindow";
import type { PlatformSettings } from "@/lib/billing";

const ITEMS = [
  { href: "/admin", key: "overview", icon: "dashboard" },
  { href: "/admin/companies", key: "companies", icon: "building" },
  { href: "/admin/payments", key: "payments", icon: "cash" },
  { href: "/admin/online", key: "online", icon: "card" },
  { href: "/admin/messages", key: "messages", icon: "send" },
  { href: "/admin/support", key: "support", icon: "message" },
  { href: "/admin/lab", key: "lab", icon: "flask" },
] as const;

export type EnvInfo = { env: "prod" | "beta"; betaReady: boolean; betaDeploy: boolean; version: string };

// Paso 6.27 · Menú lateral gris suave: SUPER ADMIN grabado arriba, logo, Production/Beta, menú, Settings en ventana
export default function AdminSidebar({ email, companies, envInfo, settings, admins }: {
  email: string; companies: number; envInfo: EnvInfo; settings: PlatformSettings; admins: string[];
}) {
  const t = useTranslations("admin");
  const path = usePathname() || "";
  const router = useRouter();
  const [open, setOpen] = useState(false);          // menú en celular
  const [cfg, setCfg] = useState(false);            // ventana de Settings
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { if (window.location.search.includes("settings=1")) setCfg(true); }, [path]);
  const on = (h: string) => (h === "/admin" ? path === "/admin" : path.startsWith(h));

  async function switchEnv(env: "prod" | "beta") {
    if (env === envInfo.env || busy) return;
    setBusy(true);
    const r = await fetch("/api/admin/env", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ env }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) router.refresh();
  }

  const item = "group flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-semibold transition-colors";
  const panel = (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-3 border-b border-[#e2e6ea] px-5 pb-5 pt-6">
        <span className="self-start rounded-lg border border-[#dadfe4] bg-[#e6e9ec] px-3 py-1.5 text-[10.5px] font-extrabold tracking-[0.14em] text-[#3f6f68] shadow-[inset_0_2px_4px_rgba(11,31,58,0.14),inset_0_-1px_0_rgba(255,255,255,0.9)] [text-shadow:0_1px_0_rgba(255,255,255,0.85)]">SUPER ADMIN</span>
        <Link href="/admin" prefetch={false} className="self-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-brightpro.png" alt="BrightPro" width={140} height={36} className="h-[34px] w-auto" />
        </Link>
      </div>

      <div className="px-4 pt-4">
        {envInfo.betaDeploy ? (
          <p className="rounded-[10px] bg-[#e6e9ed] px-3 py-2 text-center text-[12px] font-semibold text-[#334155]">BrightPro {envInfo.version}</p>
        ) : (
          <div className="flex gap-[3px] rounded-[10px] bg-[#e6e9ed] p-[3px] text-[12px] font-semibold" role="group" aria-label={t("x.envLabel")}>
            {(["prod", "beta"] as const).map((k) => {
              const sel = envInfo.env === k;
              const dis = k === "beta" && !envInfo.betaReady;
              return (
                <button key={k} type="button" disabled={dis || busy} onClick={() => switchEnv(k)} title={dis ? t("x.betaNotReady") : undefined}
                  className={`flex-1 whitespace-nowrap rounded-lg py-[7px] transition-colors ${sel ? "bg-white text-[#0b1f3a] shadow-[0_1px_2px_rgba(11,31,58,0.08)]" : "text-[#5b6675] hover:text-[#0b1f3a]"} disabled:cursor-not-allowed disabled:opacity-50`}>
                  {k === "prod" ? t("x.prod") : t("x.beta")}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <nav className="flex flex-col gap-0.5 px-3 py-3">
        <p className="px-2.5 pb-1.5 pt-2 text-[10.5px] font-bold tracking-[0.1em] text-[#6b7583]">{t("x.platform")}</p>
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} prefetch={false} onMouseEnter={() => router.prefetch(i.href)} onTouchStart={() => router.prefetch(i.href)}
            className={`${item} ${on(i.href) ? "bg-white text-[#0f766e] shadow-[0_1px_2px_rgba(11,31,58,0.06)]" : "text-[#334155] hover:bg-[#e3ece9] hover:text-[#0b1f3a]"}`}>
            <AdminIcon name={i.icon} size={18} className="transition-transform duration-150 group-hover:scale-110" />
            <span className="flex-1">{t(`nav.${i.key}`)}</span>
            {i.key === "companies" && <span className="rounded-full border border-[#dfe4e9] bg-white px-2 text-[11px] font-semibold text-[#334155]">{companies}</span>}
          </Link>
        ))}
        <button type="button" onClick={() => setCfg(true)} className={`${item} text-left ${cfg ? "bg-white text-[#0f766e]" : "text-[#334155] hover:bg-[#e3ece9] hover:text-[#0b1f3a]"}`}>
          <AdminIcon name="settings" size={18} className="transition-transform duration-150 group-hover:rotate-45" />{t("nav.settings")}
        </button>
      </nav>

      <div className="mt-auto space-y-1 border-t border-[#e2e6ea] p-3">
        <Link href="/dashboard" prefetch={false} className={`${item} text-[#334155] hover:bg-white`}><AdminIcon name="open" size={18} />{t("openApp")}</Link>
        <AdminSignOut label={t("signOut")} />
        <div className="flex items-center gap-2.5 px-3 pb-1 pt-2">
          <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#0b1f3a] text-[12px] font-bold text-white">{email.charAt(0).toUpperCase()}</span>
          <span className="min-w-0 text-[12px] leading-tight"><b className="block font-bold">{t("x.platformAdmin")}</b><span className="block truncate text-[#5b6675]" title={email}>{email}</span></span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] border-r border-[#e2e6ea] bg-[#f1f3f5] lg:block">{panel}</aside>
      {/* Celular: botón de menú arriba y el mismo panel deslizable */}
      <button type="button" onClick={() => setOpen(true)} aria-label={t("x.menu")} className="fixed left-3 top-3 z-40 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e1e5ea] bg-white text-[#334155] lg:hidden">
        <AdminIcon name="menu" size={20} />
      </button>
      <div style={{ height: "100lvh" }} className={`fixed inset-0 z-50 overscroll-none lg:hidden ${open ? "" : "pointer-events-none"}`}>
        <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-[#0b1f3a]/30 transition-opacity ${open ? "opacity-100" : "opacity-0"}`} />
        <aside className={`absolute inset-y-0 left-0 w-[284px] max-w-[85vw] bg-[#f1f3f5] shadow-xl transition-transform duration-200 ${open ? "translate-x-0" : "-translate-x-full"}`}>{panel}</aside>
      </div>
      {cfg && <SettingsWindow initial={settings} admins={admins} env={envInfo.env} onClose={() => { setCfg(false); if (window.location.search.includes("settings=1")) router.replace(path); }} />}
    </>
  );
}

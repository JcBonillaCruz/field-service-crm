"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";

// =====================================================================
// Paso 10.8 · Activar alertas del panel de admin en este teléfono o computadora.
// Usa su propio registro del service worker (alcance /admin/), así no le quita las alertas a la app normal.
// =====================================================================
const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };

export default function AdminPushButton() {
  const t = useTranslations("adminAlerts");
  const [state, setState] = useState<"loading" | "off" | "on" | "blocked" | "unsupported">("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);

  const [help, setHelp] = useState(false);
  // Al volver de los ajustes del teléfono se revisa otra vez el permiso
  useEffect(() => {
    const vis = () => {
      if (document.visibilityState !== "visible" || !("Notification" in window)) return;
      if (Notification.permission !== "denied") { setHelp(false); setState((s) => (s === "blocked" ? "off" : s)); }
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !VAPID) { setState("unsupported"); return; }
    if (Notification.permission === "denied") { setState("blocked"); return; }
    navigator.serviceWorker.getRegistration("/admin").then(async (reg) => {
      const sub = reg && /\/admin\/?$/.test(reg.scope) ? await reg.pushManager.getSubscription() : null;
      if (sub && Notification.permission === "granted") {
        setState("on");
        // Se vuelve a guardar por si el teléfono renovó la suscripción
        fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) }).catch(() => undefined);
      } else setState("off");
    }).catch(() => setState("off"));
  }, []);

  async function turnOn() {
    setBusy(true); setErr(false);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "blocked" : "off"); return; }
      // Alcance /admin (sin diagonal final) para que también cubra la pantalla /admin
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/admin" });
      // Hay que esperar a que ESTE registro quede activo antes de suscribirse (antes fallaba aquí)
      if (!reg.active) {
        const w = reg.installing || reg.waiting;
        if (w) await new Promise<void>((ok) => { const f = () => { if (w.state === "activated") { w.removeEventListener("statechange", f); ok(); } }; w.addEventListener("statechange", f); setTimeout(ok, 8000); });
      }
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) });
      const r = await fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      setState(r.ok ? "on" : "off");
      if (!r.ok) setErr(true);
    } catch { setState("off"); setErr(true); } finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/admin");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) { await fetch("/api/admin/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setState("off");
    } finally { setBusy(false); }
  }

  if (state === "loading" || state === "unsupported") return null;
  const on = state === "on";
  return (
    <span className="relative">
    <button type="button" disabled={busy} onClick={state === "blocked" ? () => setHelp((v) => !v) : on ? turnOff : turnOn}
      title={t(on ? "pushOn" : state === "blocked" ? "pushBlocked" : "pushOff")} aria-label={t(on ? "pushOn" : state === "blocked" ? "pushBlocked" : "pushOff")}
      className={`relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-colors disabled:opacity-60 ${on ? "bg-[#e2f3ef] text-[#0f766e]" : state === "blocked" ? "bg-slate-100 text-slate-500" : "bg-[#fff1e8] text-[#c2571f] hover:bg-[#ffe6d6]"}`}>
      <AdminIcon name="bell" size={15} />
      <span className="hidden sm:inline">{t(on ? "pushOnShort" : "pushOffShort")}</span>
      {!on && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-[#e8713a]" />}
      {err && <span role="alert" className="absolute right-0 top-11 z-30 w-[220px] rounded-lg border border-red-200 bg-white px-3 py-2 text-left text-[12px] font-medium text-red-600 shadow-lg">{t("pushFail")}</span>}
    </button>
    {/* Paso 10.8e: si el teléfono las tiene bloqueadas, explica cómo permitirlas (antes el botón no hacía nada) */}
    {help && (
      <span role="dialog" className="absolute right-0 top-11 z-40 w-[270px] rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-[0_14px_40px_rgba(15,40,60,0.18)] animate-[bp-pop-in_0.2s_ease-out]">
        <span className="block text-[13px] font-semibold text-[#0b1f3a]">{t("blockedTitle")}</span>
        <span className="mt-1.5 block text-[12.5px] leading-relaxed text-slate-600">{t("blockedSteps")}</span>
        <button type="button" onClick={() => setHelp(false)} className="mt-2.5 rounded-lg bg-[#0f766e] px-3 py-1.5 text-[12.5px] font-semibold text-white">{t("blockedOk")}</button>
      </span>
    )}
    </span>
  );
}

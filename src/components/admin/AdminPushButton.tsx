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

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !VAPID) { setState("unsupported"); return; }
    if (Notification.permission === "denied") { setState("blocked"); return; }
    navigator.serviceWorker.getRegistration("/admin/").then(async (reg) => {
      const sub = reg && reg.scope.endsWith("/admin/") ? await reg.pushManager.getSubscription() : null;
      if (sub && Notification.permission === "granted") {
        setState("on");
        // Se vuelve a guardar por si el teléfono renovó la suscripción
        fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) }).catch(() => undefined);
      } else setState("off");
    }).catch(() => setState("off"));
  }, []);

  async function turnOn() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "blocked" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/admin/" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) });
      const r = await fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      setState(r.ok ? "on" : "off");
    } catch { setState("off"); } finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) { await fetch("/api/admin/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setState("off");
    } finally { setBusy(false); }
  }

  if (state === "loading" || state === "unsupported") return null;
  const on = state === "on";
  return (
    <button type="button" disabled={busy || state === "blocked"} onClick={on ? turnOff : turnOn}
      title={t(on ? "pushOn" : state === "blocked" ? "pushBlocked" : "pushOff")} aria-label={t(on ? "pushOn" : state === "blocked" ? "pushBlocked" : "pushOff")}
      className={`relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-colors disabled:opacity-60 ${on ? "bg-[#e2f3ef] text-[#0f766e]" : "bg-[#fff1e8] text-[#c2571f] hover:bg-[#ffe6d6]"}`}>
      <AdminIcon name="bell" size={15} />
      <span className="hidden sm:inline">{t(on ? "pushOnShort" : "pushOffShort")}</span>
      {!on && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-[#e8713a]" />}
    </button>
  );
}

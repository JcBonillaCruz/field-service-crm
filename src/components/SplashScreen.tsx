"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { hideSplash, splashPending } from "@/lib/splash";

// =====================================================================
// Pantalla de bienvenida de BrightPro (solo la marca BrightPro, nunca el logo del cliente).
// Aparece después de escribir tus datos en el login, y también al abrir/recargar la app con la
// sesión ya iniciada, mientras se cargan los datos del panel. Nunca en la pantalla de login
// ni en las páginas públicas que ven tus clientes, ni al moverte entre pantallas.
// =====================================================================
const MIN_MS = 1100; // siempre se alcanza a ver la animación (también al abrir la app instalada)
const MAX_MS = 12000;
const FADE_MS = 450;
// Paso 6.22: si algo se atora (internet lento, Wi-Fi que no deja pasar), nunca se queda cargando para siempre:
// a los 12 s aparece "Está tardando más de lo normal" con Reintentar, Volver a iniciar sesión y Ayuda.
const SLOW_MS = 12000;

export default function SplashScreen() {
  const path = usePathname() || "/";
  // Al ABRIR o RECARGAR la app con la sesión ya iniciada (entra directo al panel), también sale.
  // Se dibuja desde el primer instante (antes de que lleguen los datos), así nunca se ve la pantalla en blanco.
  const [phase, setPhase] = useState<"on" | "out" | "off">(() => (path.startsWith("/dashboard") || path === "/app" ? "on" : "off"));
  const shownAt = useRef(0);
  const t = useTranslations("splash");
  const [slow, setSlow] = useState(false);
  // Vigilante: corre en CUALQUIER pantalla (también si se quedó en el login esperando la respuesta)
  useEffect(() => {
    if (phase !== "on") { setSlow(false); return; }
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [phase]);
  const fromLaunch = useRef(path === "/app"); // abierta desde el ícono de la app instalada
  // Al abrir la app, el tiempo mínimo cuenta desde que la animación aparece en pantalla
  useEffect(() => { if (phase === "on") shownAt.current = performance.now(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Encender: al enviar el login (evento) o si la página se recargó a mitad del ingreso
  useEffect(() => {
    const on = () => { shownAt.current = performance.now(); setPhase("on"); };
    const off = () => setPhase("off");
    if (splashPending()) on();
    window.addEventListener("bp-splash:show", on);
    window.addEventListener("bp-splash:hide", off);
    return () => { window.removeEventListener("bp-splash:show", on); window.removeEventListener("bp-splash:hide", off); };
  }, []);

  // Apagar con desvanecido cuando el panel ya está dibujado y sin pantallas de carga
  useEffect(() => {
    if (phase !== "on") return;
    // Si la sesión no estaba abierta y terminó en el login, se quita enseguida
    if (fromLaunch.current && (path === "/" || path === "/signup")) { fromLaunch.current = false; setPhase("off"); hideSplash(); return; }
    // Paso S.1: fuera del panel normal (panel de admin, aviso de cuenta del panel…) no hay "listo" que esperar:
    // se quita al pasar el tiempo mínimo. Antes se quedaba cargando y salía "Volver a intentar".
    if (!path.startsWith("/dashboard") && path !== "/app" && path !== "/admin-login") {
      const tm = setTimeout(() => { setPhase("off"); hideSplash(); }, Math.max(0, MIN_MS - (performance.now() - shownAt.current)));
      return () => clearTimeout(tm);
    }
    if (!path.startsWith("/dashboard")) return;
    const ready = () => Boolean(document.querySelector("[data-bp-ready]")) && !document.querySelector("[data-bp-loading]");
    let done = false;
    let t1: ReturnType<typeof setTimeout> | undefined, t2: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return;
      done = true; mo.disconnect();
      t1 = setTimeout(() => {
        setPhase("out");
        t2 = setTimeout(() => { setPhase("off"); hideSplash(); }, FADE_MS);
      }, Math.max(0, MIN_MS - (performance.now() - shownAt.current)));
    };
    const mo = new MutationObserver(() => { if (ready()) finish(); });
    if (ready()) finish(); else mo.observe(document.body, { childList: true, subtree: true, attributes: true });
    const maxT = setTimeout(finish, MAX_MS);
    return () => { mo.disconnect(); clearTimeout(maxT); if (t1) clearTimeout(t1); if (t2) clearTimeout(t2); };
  }, [phase, path]);

  if (phase === "off") return null;
  const retry = () => { hideSplash(); window.location.assign(path.startsWith("/dashboard") ? path : "/dashboard"); };
  const back = () => { hideSplash(); setPhase("off"); window.location.assign("/"); };
  return (
    <div aria-hidden={slow ? undefined : "true"} role={slow ? "alertdialog" : undefined}
      className={`fixed inset-0 z-[300] flex flex-col items-center justify-center bg-white px-6 transition-opacity ease-out motion-reduce:transition-none ${phase === "out" ? "pointer-events-none opacity-0" : "opacity-100 animate-[bp-splash-in_0.25s_ease-out]"}`}
      style={{ transitionDuration: `${FADE_MS}ms`, backgroundImage: "radial-gradient(70% 55% at 50% 38%, #eaf7f3 0%, rgba(255,255,255,0) 70%)" }}>
      <div className="animate-[bp-splash-pulse_1.8s_ease-in-out_infinite] motion-reduce:animate-none">
        {/* <img> normal (sin el optimizador de imágenes): el logo siempre carga, aunque el optimizador falle */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-brightpro.png" alt="BrightPro" width={220} height={44} className="h-auto w-[180px] sm:w-[220px]" />
      </div>
      <div className="mt-8 h-1 w-40 overflow-hidden rounded-full bg-[#e3efec]">
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-[#0f766e] to-[#14a39a] animate-[bp-splash-bar_1.2s_ease-in-out_infinite] motion-reduce:animate-none" />
      </div>
      {slow && (
        <div className="mt-8 w-full max-w-sm animate-[bp-splash-in_0.3s_ease-out] text-center">
          <p className="text-[16px] font-semibold text-[#0b1f3a]">{t("slowTitle")}</p>
          <p className="mt-1 text-[14px] text-slate-500">{t("slowSub")}</p>
          <div className="mt-5 flex flex-col gap-2">
            <button type="button" onClick={retry}
              className="w-full rounded-lg bg-[#0f766e] py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#0c5f59] active:scale-[0.99]">{t("retry")}</button>
            <button type="button" onClick={back}
              className="w-full rounded-lg border border-slate-200 bg-white py-3 text-[15px] font-medium text-slate-700 transition-colors hover:border-[#14a39a] hover:text-[#0f766e]">{t("backToLogin")}</button>
            <a href="/?help=1" onClick={() => hideSplash()} className="py-2 text-[14px] font-medium text-[#0f766e] hover:underline">{t("help")}</a>
          </div>
        </div>
      )}
    </div>
  );
}

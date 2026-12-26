"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { connectLive, onLive } from "@/lib/live";

// =====================================================================
// Paso 10.5i · Todo conectado en tiempo real.
// Cuando cambia una cotización, factura, cobro, trabajo o visita de la compañía (en este aparato, en otro, o porque
// el cliente pagó en línea), las pantallas abiertas se ponen al día solas: listas, detalle, tablero, reportes.
// No toca formularios abiertos (nuevo / editar) para no borrar lo que se está escribiendo.
// =====================================================================
const GAP = 5000; // como mucho una recarga cada 5 s aunque lleguen muchos cambios seguidos (cada recarga usa servidor)
const TABLES = ["sales_docs", "sales_payments", "jobs", "job_visits"] as const;

export default function LiveSync({ companyId }: { companyId: string }) {
  const router = useRouter();
  const path = usePathname();
  const editing = useRef(false);
  editing.current = /\/(new|edit)(\/|$)/.test(path ?? "");
  // Velocidad (25 dic): UNA sola conexión para toda la visita. Antes se cerraba y se abría en cada cambio de pantalla,
  // y eso cargaba la base de datos justo cuando la persona estaba navegando.
  useEffect(() => {
    const disconnect = connectLive(companyId);
    let tm: ReturnType<typeof setTimeout> | undefined;
    let pending = false, last = 0;
    const refresh = () => {
      if (editing.current) return;
      if (document.visibilityState !== "visible") { pending = true; return; }
      clearTimeout(tm);
      tm = setTimeout(() => { if (!editing.current) { last = Date.now(); router.refresh(); } }, Math.max(900, last + GAP - Date.now())); // varios cambios juntos (pago → factura → cotización → trabajo) = una sola recarga
    };
    const off = onLive(TABLES, refresh);
    const onShow = () => { if (document.visibilityState === "visible" && pending) { pending = false; refresh(); } };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearTimeout(tm); off(); disconnect(); document.removeEventListener("visibilitychange", onShow); };
  }, [companyId, router]);
  return null;
}

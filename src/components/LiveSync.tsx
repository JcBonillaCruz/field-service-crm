"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// =====================================================================
// Paso 10.5i · Todo conectado en tiempo real.
// Cuando cambia una cotización, factura, cobro, trabajo o visita de la compañía (en este aparato, en otro, o porque
// el cliente pagó en línea), las pantallas abiertas se ponen al día solas: listas, detalle, tablero, reportes.
// No toca formularios abiertos (nuevo / editar) para no borrar lo que se está escribiendo.
// =====================================================================
const TABLES = ["sales_docs", "sales_payments", "jobs", "job_visits"] as const;

export default function LiveSync({ companyId }: { companyId: string }) {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    const editing = /\/(new|edit)(\/|$)/.test(path ?? "");
    if (editing) return;
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    const refresh = () => {
      if (document.visibilityState !== "visible") { pending = true; return; }
      clearTimeout(tm);
      tm = setTimeout(() => router.refresh(), 900); // varios cambios juntos (pago → factura → cotización → trabajo) = una sola recarga
    };
    let ch = sb.channel(`live-${companyId}`);
    TABLES.forEach((table) => { ch = ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `company_id=eq.${companyId}` }, refresh); });
    ch.subscribe();
    const onShow = () => { if (document.visibilityState === "visible" && pending) { pending = false; refresh(); } };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearTimeout(tm); sb.removeChannel(ch); document.removeEventListener("visibilitychange", onShow); };
  }, [companyId, path, router]);
  return null;
}

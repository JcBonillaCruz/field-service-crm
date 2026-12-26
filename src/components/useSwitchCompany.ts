"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef } from "react";
import { openScreen } from "@/app/actions/open-screen";
import { MODULE_COOKIE } from "@/i18n/module-words";
import { moduleOf } from "@/lib/admin-data";
import { canManageInventory } from "@/lib/inventory";
import { canManageJobs } from "@/lib/jobs";
import { NAV_START, setCurrentCompany, type CompanySummary } from "@/lib/types";

// =====================================================================
// Velocidad 4 (25 dic) · Cambiar de compañía en UN solo viaje al servidor.
// Antes eran 4 o 5, uno detrás de otro: la sección (que solo redirigía) → refrescar → el panel → refrescar otra vez,
// y uno más si la compañía nueva era de otro oficio (para cambiar las palabras: técnico / colaborador / plomero).
// Ahora la compañía y su oficio se guardan primero y se pide directo la pantalla final.
// Se llega a la misma pantalla de siempre: el inicio de la sección donde estaba.
// =====================================================================
export function landingFor(pathname: string, c: Pick<CompanySummary, "role" | "industry">): string {
  const section = pathname.match(/^\/dashboard\/[^/]+/)?.[0];
  if (!section) return c.role === "technician" ? "/dashboard/jobs/mine" : "/dashboard";
  if (section === "/dashboard/jobs") return canManageJobs(c.role) ? "/dashboard/jobs/dashboard" : "/dashboard/jobs/mine";
  if (section === "/dashboard/inventory") return canManageInventory(c.role) ? section : "/dashboard/inventory/van";
  if (section === "/dashboard/tools") return "/dashboard/tools/qr";
  if (section === "/dashboard/construction") {
    // Construcción solo existe en compañías de construcción; en las demás se abre el inicio (antes: "página no encontrada")
    if (moduleOf(c.industry) !== "construction") return c.role === "technician" ? "/dashboard/jobs/mine" : "/dashboard";
    return c.role === "technician" ? "/dashboard/construction/diary" : "/dashboard/construction/dashboard";
  }
  return section;
}

export function useSwitchCompany(companies: CompanySummary[]) {
  const router = useRouter();
  const last = useRef(0);
  return useCallback((id: string, to?: string) => {
    const c = companies.find((x) => x.id === id);
    if (!c) return;
    const turn = ++last.current;
    setCurrentCompany(id);
    document.cookie = `${MODULE_COOKIE}=${moduleOf(c.industry)}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new Event(NAV_START)); // la barra de carga arranca al tocar
    const here = window.location.pathname, target = to ?? landingFor(here, c);
    if (target === here) { router.refresh(); return; }
    // Sin conexión o si algo falla: se abre la pantalla de la forma normal
    openScreen(target).catch(() => { if (turn === last.current) window.location.assign(target); });
  }, [companies, router]);
}

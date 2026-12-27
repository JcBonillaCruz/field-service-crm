"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { today } from "@/lib/sales";

// =====================================================================
// La hora de la compañía (26 dic 2026). El servidor vive en hora universal: después de las 6 p.m. en Dallas ya es "mañana".
// El panel manda aquí la fecha y hora de la compañía (Configuración de Trabajos → zona horaria); el primer dibujo usa esa
// hora, igual en el servidor y en el navegador, y enseguida sigue el reloj del aparato.
// Regla: una pantalla que dibuja "hoy" o "ahora" usa useToday() / useStartNow(), nunca new Date() directo en el primer dibujo.
// =====================================================================
const Ctx = createContext<string>(""); // "2026-12-26T20:41", hora de la compañía
const never = () => () => {};

export function ClockProvider({ now, children }: { now: string; children: React.ReactNode }) {
  return <Ctx.Provider value={now}>{children}</Ctx.Provider>;
}

// Hoy, como 2026-12-26
export function useToday(): string {
  const now = useContext(Ctx);
  return useSyncExternalStore(never, () => today(), () => now.slice(0, 10) || today());
}

// "Ahora" para arrancar un useState: useState(useStartNow())
export function useStartNow(): () => Date {
  const now = useContext(Ctx);
  const first = useSyncExternalStore(never, () => false, () => true);
  return () => {
    if (!first || !now) return new Date();
    const [y, m, d, h, min] = now.split(/\D/).map(Number);
    return new Date(y, m - 1, d, h, min);
  };
}

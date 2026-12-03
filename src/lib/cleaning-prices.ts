import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// Paso 7.1c/d · Precios de limpieza por empresa (tabla cleaning_prices).
// Servicios de fábrica (Regular, Deep…) + servicios propios que agrega la empresa (Carpet cleaning, Ventanas…).
// Cada servicio se cobra por pie cuadrado o por cuartos (base + recámaras + baños), nunca menos que el mínimo.
// =====================================================================
export const SVCS = ["regular", "deep", "office", "move_in", "move_out", "post", "new", "turnover"] as const;
export type BuiltIn = (typeof SVCS)[number];
export type Method = "sqft" | "rooms";
export type Rate = { method: Method; sqft: number; base: number; bed: number; bath: number; min: number };
export type Extra = { name: string; price: number };
export type Freq = "once" | "weekly" | "biweekly" | "monthly";
export type Custom = { id: string; name: string };
export type CleaningPrices = { rates: Record<string, Rate>; custom: Custom[]; extras: Extra[]; freq: Record<Exclude<Freq, "once">, number> };

export const emptyRate = (): Rate => ({ method: "sqft", sqft: 0, base: 0, bed: 0, bath: 0, min: 0 });
const r = (sqft: number, min: number, base = 0, bed = 0, bath = 0, method: Method = "sqft"): Rate => ({ method, sqft, base, bed, bath, min });
export function defaultPrices(es: boolean): CleaningPrices {
  return {
    rates: {
      regular: r(0.1, 120, 90, 15, 20), deep: r(0.2, 220, 160, 25, 35), office: r(0.12, 120),
      move_in: r(0.18, 250, 180, 30, 40), move_out: r(0.2, 250, 180, 30, 40),
      post: r(0.3, 300), new: r(0.25, 300), turnover: r(0.1, 100, 80, 15, 20),
    },
    custom: [],
    extras: (es
      ? [["Horno por dentro", 35], ["Refrigerador por dentro", 35], ["Gabinetes por dentro", 40], ["Ventanas por dentro", 40], ["Baseboards", 30], ["Persianas", 30], ["Lavar y doblar ropa (1 carga)", 20], ["Pelo de mascotas", 20]]
      : [["Inside the oven", 35], ["Inside the fridge", 35], ["Inside cabinets", 40], ["Interior windows", 40], ["Baseboards", 30], ["Blinds", 30], ["Laundry (1 load)", 20], ["Pet hair", 20]]
    ).map(([name, price]) => ({ name: String(name), price: Number(price) })),
    freq: { weekly: 15, biweekly: 10, monthly: 5 },
  };
}
// Todos los servicios en orden: los de fábrica y luego los propios
export const serviceIds = (p: CleaningPrices) => [...SVCS, ...p.custom.map((c) => c.id)];
export const isBuiltIn = (id: string): id is BuiltIn => (SVCS as readonly string[]).includes(id);

export async function loadCleaningPrices(sb: SupabaseClient, companyId: string, es: boolean): Promise<CleaningPrices> {
  const base = defaultPrices(es);
  const { data } = await sb.from("cleaning_prices").select("data").eq("company_id", companyId).maybeSingle();
  const saved = ((data as { data: Partial<CleaningPrices> } | null)?.data ?? {}) as Partial<CleaningPrices>;
  const custom = (saved.custom ?? []).filter((c) => c?.id && c?.name);
  const rates: Record<string, Rate> = {};
  for (const id of [...SVCS, ...custom.map((c) => c.id)]) rates[id] = { ...(base.rates[id] ?? emptyRate()), ...((saved.rates?.[id] as Partial<Rate>) ?? {}) };
  return { rates, custom, extras: saved.extras?.length ? saved.extras : base.extras, freq: { ...base.freq, ...(saved.freq ?? {}) } };
}

export async function saveCleaningPrices(sb: SupabaseClient, companyId: string, p: CleaningPrices, by?: string) {
  return sb.from("cleaning_prices").upsert({ company_id: companyId, data: p, updated_at: new Date().toISOString(), updated_by_name: by ?? null });
}

export function servicePrice(rate: Rate, input: { sqft: number; beds: number; baths: number }) {
  const raw = rate.method === "sqft" ? input.sqft * rate.sqft : rate.base + input.beds * rate.bed + input.baths * rate.bath;
  return Math.round(Math.max(rate.min, raw) * 100) / 100;
}
export const num = (v: string) => { const x = Number(String(v).replace(/[^0-9.]/g, "")); return Number.isFinite(x) ? x : 0; };

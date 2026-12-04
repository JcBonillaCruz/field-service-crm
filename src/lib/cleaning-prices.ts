import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// Paso 7.1c/d · Precios de limpieza por empresa (tabla cleaning_prices).
// Servicios de fábrica (Regular, Deep…) + servicios propios que agrega la empresa (Carpet cleaning, Ventanas…).
// Cada servicio se cobra por pie cuadrado o por cuartos (base + recámaras + baños), nunca menos que el mínimo.
// =====================================================================
export const SVCS = ["regular", "deep", "office", "move_in", "move_out", "post", "new", "turnover"] as const;
export type BuiltIn = (typeof SVCS)[number];
export type Method = "sqft" | "rooms";
// Paso 7.3e: cada servicio tiene lo que INCLUYE (sin precio, sale en la cotización) y sus propios EXTRAS con precio
// Paso 7.6d: "por cuartos" también cobra cocina, sala, comedor… (room) además de recámaras y baños
export const OTHER_ROOMS = ["kitchen", "living", "dining", "laundry", "office", "garage", "hallway", "other"] as const;
export type OtherRoom = (typeof OTHER_ROOMS)[number];
export type Rate = { method: Method; sqft: number; base: number; bed: number; bath: number; min: number; room?: Partial<Record<OtherRoom, number>>; includes?: string[]; extras?: Extra[] };
export type Extra = { name: string; price: number };
export type Freq = "once" | "weekly" | "biweekly" | "monthly";
export type Custom = { id: string; name: string };
// dirt: % extra por cuarto según qué tan sucio esté (medio / muy sucio); sale como renglón aparte en la cotización
export type Dirt = { medium: number; very_heavy: number };
export type CleaningPrices = { rates: Record<string, Rate>; custom: Custom[]; extras: Extra[]; freq: Record<Exclude<Freq, "once">, number>; dirt: Dirt };

export const emptyRate = (): Rate => ({ method: "sqft", sqft: 0, base: 0, bed: 0, bath: 0, min: 0 });
const rm = (k: number, l: number, d: number, o: number): Partial<Record<OtherRoom, number>> => ({ kitchen: k, living: l, dining: d, laundry: o, office: o, garage: o, hallway: o, other: o });
const r = (sqft: number, min: number, base = 0, bed = 0, bath = 0, method: Method = "sqft", room?: Partial<Record<OtherRoom, number>>): Rate => ({ method, sqft, base, bed, bath, min, room });
export function defaultPrices(es: boolean): CleaningPrices {
  return {
    rates: {
      regular: r(0.1, 120, 90, 15, 20, "sqft", rm(20, 10, 10, 10)), deep: r(0.2, 220, 160, 25, 35, "sqft", rm(35, 20, 15, 15)), office: r(0.12, 120),
      move_in: r(0.18, 250, 180, 30, 40, "sqft", rm(35, 20, 15, 15)), move_out: r(0.2, 250, 180, 30, 40, "sqft", rm(35, 20, 15, 15)),
      post: r(0.3, 300), new: r(0.25, 300), turnover: r(0.1, 100, 80, 15, 20, "sqft", rm(20, 10, 10, 10)),
    },
    custom: [],
    extras: (es
      ? [["Horno por dentro", 35], ["Refrigerador por dentro", 35], ["Gabinetes por dentro", 40], ["Ventanas por dentro", 40], ["Baseboards", 30], ["Persianas", 30], ["Lavar y doblar ropa (1 carga)", 20]]
      : [["Inside the oven", 35], ["Inside the fridge", 35], ["Inside cabinets", 40], ["Interior windows", 40], ["Baseboards", 30], ["Blinds", 30], ["Laundry (1 load)", 20]]
    ).map(([name, price]) => ({ name: String(name), price: Number(price) })),
    freq: { weekly: 15, biweekly: 10, monthly: 5 },
    dirt: { medium: 15, very_heavy: 35 },
  };
}
// ---- Qué incluye cada servicio y sus extras (de fábrica; cada empresa los cambia en Configuración) ----
const L = <T,>(es: boolean, en: T, sp: T): T => (es ? sp : en);
const X = (list: [string, number][]) => list.map(([name, price]) => ({ name, price }));
export function defaultIncludes(id: string, es: boolean): string[] {
  const regular = L(es,
    ["Dust all reachable surfaces", "Kitchen counters, sink and outside of appliances", "Clean and disinfect bathrooms (toilet, tub/shower, sinks, mirrors)", "Vacuum and mop floors", "Empty trash", "Make beds", "Remove pet hair from floors and furniture"],
    ["Sacudir todas las superficies al alcance", "Cubiertas, fregadero y exterior de aparatos de cocina", "Limpiar y desinfectar baños (inodoro, tina/regadera, lavabos, espejos)", "Aspirar y trapear pisos", "Sacar la basura", "Tender camas", "Quitar el pelo de mascotas de pisos y muebles"]);
  const deepAdds = L(es,
    ["Inside and outside of cabinets", "Inside the oven and microwave", "Inside the fridge", "Baseboards and door frames", "Interior windows and sills", "Blinds and light fixtures", "Spot clean walls"],
    ["Gabinetes por dentro y por fuera", "Horno y microondas por dentro", "Refrigerador por dentro", "Baseboards y marcos de puertas", "Ventanas por dentro y repisas", "Persianas y lámparas", "Manchas en paredes"]);
  const move = L(es,
    ["Inside all cabinets and drawers", "Inside closets and shelves", "Inside oven, fridge and dishwasher", "Baseboards, doors and frames", "Interior windows, sills and tracks", "Light switches and outlets", "Clean and disinfect bathrooms", "Vacuum and mop all floors", "Remove pet hair from floors and furniture"],
    ["Todos los gabinetes y cajones por dentro", "Closets y repisas por dentro", "Horno, refrigerador y lavaplatos por dentro", "Baseboards, puertas y marcos", "Ventanas por dentro, repisas y rieles", "Apagadores y contactos", "Limpiar y desinfectar baños", "Aspirar y trapear todos los pisos", "Quitar el pelo de mascotas de pisos y muebles"]);
  const map: Record<string, string[]> = {
    regular, deep: [...regular, ...deepAdds], move_in: move, move_out: move,
    office: L(es, ["Empty trash and recycling", "Dust desks and surfaces", "Break room and kitchen", "Clean and disinfect restrooms", "Vacuum and mop floors", "Glass doors and entry"],
      ["Sacar basura y reciclaje", "Sacudir escritorios y superficies", "Cocineta y área de descanso", "Limpiar y desinfectar baños", "Aspirar y trapear pisos", "Puertas de vidrio y entrada"]),
    post: L(es, ["Remove construction dust from all surfaces", "Inside cabinets and drawers", "Windows, sills and tracks", "Remove stickers and paint spots", "Fixtures, outlets and switches", "Baseboards and door frames", "Vacuum and mop floors"],
      ["Quitar el polvo de obra de todas las superficies", "Gabinetes y cajones por dentro", "Ventanas, repisas y rieles", "Quitar etiquetas y manchas de pintura", "Accesorios, contactos y apagadores", "Baseboards y marcos de puertas", "Aspirar y trapear pisos"]),
    turnover: L(es, ["Change sheets and towels", "Kitchen and dishes", "Clean and disinfect bathrooms", "Restock basics (toilet paper, soap)", "Vacuum and mop", "Take out trash", "Check for damage or missing items"],
      ["Cambiar sábanas y toallas", "Cocina y trastes", "Limpiar y desinfectar baños", "Reponer lo básico (papel, jabón)", "Aspirar y trapear", "Sacar la basura", "Revisar daños o cosas faltantes"]),
  };
  map.new = map.post;
  return map[id] ?? [];
}
export function defaultExtras(id: string, es: boolean, general: Extra[]): Extra[] {
  const ext = X(L(es, [["Exterior windows", 50], ["Garage", 60], ["Move furniture", 40], ["Inside the dishwasher", 20], ["Laundry (1 load)", 20]] as [string, number][],
    [["Ventanas por fuera", 50], ["Garage", 60], ["Mover muebles", 40], ["Lavaplatos por dentro", 20], ["Lavar y doblar ropa (1 carga)", 20]] as [string, number][]));
  const map: Record<string, Extra[]> = {
    regular: general, deep: ext,
    move_in: X(L(es, [["Exterior windows", 50], ["Garage", 60], ["Wash walls", 60], ["Patio or balcony", 40], ["Carpet shampoo (per room)", 45]] as [string, number][],
      [["Ventanas por fuera", 50], ["Garage", 60], ["Lavar paredes", 60], ["Patio o balcón", 40], ["Lavar alfombra (por cuarto)", 45]] as [string, number][])),
    office: X(L(es, [["Inside the fridge", 35], ["Interior windows", 40], ["Carpet spot cleaning", 40], ["Restock supplies", 15]] as [string, number][],
      [["Refrigerador por dentro", 35], ["Ventanas por dentro", 40], ["Manchas en alfombra", 40], ["Reponer insumos", 15]] as [string, number][])),
    post: X(L(es, [["Exterior windows", 50], ["Garage", 60], ["Pressure wash patio", 80]] as [string, number][],
      [["Ventanas por fuera", 50], ["Garage", 60], ["Lavar patio a presión", 80]] as [string, number][])),
    turnover: X(L(es, [["Laundry (1 load)", 20], ["Inside the fridge", 35], ["Restock supplies", 15]] as [string, number][],
      [["Lavar y doblar ropa (1 carga)", 20], ["Refrigerador por dentro", 35], ["Reponer insumos", 15]] as [string, number][])),
  };
  map.move_out = map.move_in; map.new = map.post;
  return map[id] ?? general;
}
// Lo que incluye y los extras de un servicio (con lo de fábrica si la empresa no los ha cambiado)
export const includesOf = (p: CleaningPrices, id: string) => (p.rates[id]?.includes ?? []).filter((x) => x.trim());
export const extrasOf = (p: CleaningPrices, id: string) => (p.rates[id]?.extras ?? p.extras).filter((e) => e.name.trim());

// Todos los servicios en orden: los de fábrica y luego los propios
export const serviceIds = (p: CleaningPrices) => [...SVCS, ...p.custom.map((c) => c.id)];
export const isBuiltIn = (id: string): id is BuiltIn => (SVCS as readonly string[]).includes(id);

export async function loadCleaningPrices(sb: SupabaseClient, companyId: string, es: boolean): Promise<CleaningPrices> {
  const base = defaultPrices(es);
  const { data } = await sb.from("cleaning_prices").select("data").eq("company_id", companyId).maybeSingle();
  const saved = ((data as { data: Partial<CleaningPrices> } | null)?.data ?? {}) as Partial<CleaningPrices>;
  const custom = (saved.custom ?? []).filter((c) => c?.id && c?.name);
  const rates: Record<string, Rate> = {};
  const general = saved.extras?.length ? saved.extras : base.extras;
  for (const id of [...SVCS, ...custom.map((c) => c.id)]) {
    const own = (saved.rates?.[id] as Partial<Rate>) ?? {};
    const b = base.rates[id] ?? emptyRate();
    rates[id] = { ...b, ...own, room: { ...(b.room ?? {}), ...(own.room ?? {}) }, includes: own.includes ?? defaultIncludes(id, es), extras: own.extras ?? defaultExtras(id, es, general) };
  }
  return { rates, custom, extras: general, freq: { ...base.freq, ...(saved.freq ?? {}) }, dirt: { ...base.dirt, ...(saved.dirt ?? {}) } };
}

export async function saveCleaningPrices(sb: SupabaseClient, companyId: string, p: CleaningPrices, by?: string) {
  return sb.from("cleaning_prices").upsert({ company_id: companyId, data: p, updated_at: new Date().toISOString(), updated_by_name: by ?? null });
}

export function servicePrice(rate: Rate, input: { sqft: number; beds: number; baths: number; others?: Partial<Record<OtherRoom, number>> }) {
  const extraRooms = Object.entries(input.others ?? {}).reduce((a, [k, n]) => a + (Number(n) || 0) * (rate.room?.[k as OtherRoom] ?? 0), 0);
  const raw = rate.method === "sqft" ? input.sqft * rate.sqft : rate.base + input.beds * rate.bed + input.baths * rate.bath + extraRooms;
  return Math.round(Math.max(rate.min, raw) * 100) / 100;
}
export const num = (v: string) => { const x = Number(String(v).replace(/[^0-9.]/g, "")); return Number.isFinite(x) ? x : 0; };

import type { CleaningPrices } from "@/lib/cleaning-prices";
import { OTHER_ROOMS, OtherRoom, emptyRate, servicePrice } from "@/lib/cleaning-prices";

// =====================================================================
// Paso 7.2 · Revisión de la casa antes de cotizar (walkthrough) — solo Limpieza.
// Cada cuarto: nivel de suciedad (5 niveles), nota y fotos. Paso 7.6a: los extras son de toda la casa (house_extras),
// no de cada cuarto; los extras por cuarto de revisiones viejas se siguen contando.
// Lo marcado sugiere el servicio (muchos cuartos "pesados" → Deep) y los renglones de la cotización.
// =====================================================================
export const ROOM_KINDS = ["kitchen", "bathroom", "bedroom", "living", "dining", "laundry", "office", "garage", "hallway", "other"] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];
// Paso 7.6d: solo 3 niveles (Ligero · Medio · Muy sucio). "fair" y "heavy" quedan de revisiones viejas y se convierten al cargar.
export const LEVELS = ["light", "medium", "very_heavy"] as const;
export type Level = (typeof LEVELS)[number] | "fair" | "heavy";
export const normLevel = (l: Level | null): (typeof LEVELS)[number] | null => (l === "fair" ? "light" : l === "heavy" ? "very_heavy" : l);
export type HouseExtra = { name: string; price: number; qty: number };
export const isHeavy = (l: Level | null) => l === "heavy" || l === "very_heavy";
export type Room = { id: string; kind: RoomKind; name: string; level: Level | null; extras: string[]; note: string; photos: string[] };
export type WalkLine = { name: string; description: string; quantity: number; rate: number; discount: number; discount_type: "percent" | "flat"; amount: number };
export type Walkthrough = {
  id: string; company_id: string; customer_id: string | null; address_id: string | null; customer_name: string; site_label: string | null;
  service: string; sqft: number; beds: number; baths: number; rooms: Room[]; notes: string | null; house_extras?: HouseExtra[] | null;
  suggested_lines: WalkLine[]; suggested_total: number; quote_id: string | null; coupon_code?: string | null;
  created_by_name: string | null; created_at: string; updated_at: string;
};
export const WALK_SELECT = "id, company_id, customer_id, address_id, customer_name, site_label, service, sqft, beds, baths, rooms, notes, house_extras, suggested_lines, suggested_total, quote_id, coupon_code, created_by_name, created_at, updated_at";

export const rid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const blankRoom = (kind: RoomKind, name: string): Room => ({ id: rid(), kind, name, level: null, extras: [], note: "", photos: [] });
export const touched = (r: Room) => Boolean(r.level || r.extras.length || r.note.trim() || r.photos.length);

// Mantiene tantas recámaras / baños como diga la casa: agrega los que faltan y quita solo los que no se han tocado
export function syncRooms(rooms: Room[], kind: "bedroom" | "bathroom", count: number, nameOf: (n: number) => string): Room[] {
  const want = Math.max(0, Math.ceil(count));
  let list = [...rooms];
  let have = list.filter((r) => r.kind === kind);
  while (have.length < want) {
    const room = blankRoom(kind, nameOf(have.length + 1));
    const lastIdx = list.map((r) => r.kind).lastIndexOf(kind);
    list = lastIdx >= 0 ? [...list.slice(0, lastIdx + 1), room, ...list.slice(lastIdx + 1)] : [...list, room];
    have = list.filter((r) => r.kind === kind);
  }
  for (let i = have.length - 1; i >= want; i--) if (!touched(have[i])) list = list.filter((r) => r.id !== have[i].id);
  return list;
}

// Sugerencia de servicio: 2+ cuartos pesados, o cocina/baño pesado → Deep
export function suggestService(rooms: Room[]): "deep" | null {
  const heavy = rooms.filter((r) => isHeavy(r.level));
  return heavy.length >= 2 || heavy.some((r) => r.kind === "kitchen" || r.kind === "bathroom") ? "deep" : null;
}

// Renglones sugeridos para la cotización: el servicio (por tamaño) + cada extra marcado (cantidad = cuartos que lo piden)
export function walkLines(p: CleaningPrices, w: { service: string; sqft: number; beds: number; baths: number; rooms: Room[]; houseExtras?: HouseExtra[] }, label: {
  service: string; size: string; summary: string; extraDesc: (rooms: string) => string;
  dirt?: string; level?: (l: string) => string; // Paso 7.6d: renglón aparte por suciedad (transparente para el cliente)
}): { lines: WalkLine[]; total: number } {
  const rate = p.rates[w.service] ?? emptyRate();
  const others: Partial<Record<OtherRoom, number>> = {};
  for (const r of w.rooms) if ((OTHER_ROOMS as readonly string[]).includes(r.kind)) others[r.kind as OtherRoom] = (others[r.kind as OtherRoom] ?? 0) + 1;
  const svc = servicePrice(rate, { sqft: w.sqft, beds: w.beds, baths: w.baths, others });
  // Lo que el cliente pidió en cada cuarto sale en la descripción, para que quede claro en la cotización
  const asks = w.rooms.filter((r) => r.note.trim()).map((r) => `${r.name}: ${r.note.trim()}`);
  const lines: WalkLine[] = [{ name: label.service, description: [[label.size, label.summary].filter(Boolean).join(" · "), ...asks].filter(Boolean).join("\n"), quantity: 1, rate: svc, discount: 0, discount_type: "percent", amount: svc }];
  // Suciedad: cada cuarto "vale" su precio (por cuartos) o una parte igual del servicio; medio y muy sucio suman su %
  const pct = (l: Level | null) => { const n = normLevel(l); return n === "medium" ? p.dirt?.medium ?? 0 : n === "very_heavy" ? p.dirt?.very_heavy ?? 0 : 0; };
  const share = w.rooms.length ? svc / w.rooms.length : 0;
  const worth = (r: Room) => {
    if (rate.method !== "rooms") return share;
    const v = r.kind === "bedroom" ? rate.bed : r.kind === "bathroom" ? rate.bath : rate.room?.[r.kind as OtherRoom] ?? 0;
    return v > 0 ? v : share;
  };
  const dirty = w.rooms.filter((r) => pct(r.level) > 0);
  const extra = Math.round(dirty.reduce((a, r) => a + (worth(r) * pct(r.level)) / 100, 0) * 100) / 100;
  if (extra > 0 && label.dirt) {
    lines.push({ name: label.dirt, description: dirty.map((r) => `${r.name}: ${label.level?.(normLevel(r.level) ?? "") ?? ""}`).join(" · "), quantity: 1, rate: extra, discount: 0, discount_type: "percent", amount: extra });
  }
  // Extras de toda la casa (Paso 7.6a)
  for (const x of w.houseExtras ?? []) {
    if (!x.name.trim() || !(x.qty > 0)) continue;
    lines.push({ name: x.name, description: "", quantity: x.qty, rate: x.price, discount: 0, discount_type: "percent", amount: Math.round(x.price * x.qty * 100) / 100 });
  }
  // Revisiones viejas: extras marcados por cuarto
  const byExtra = new Map<string, string[]>();
  for (const r of w.rooms) for (const x of r.extras ?? []) byExtra.set(x, [...(byExtra.get(x) ?? []), r.name]);
  for (const [name, rooms] of Array.from(byExtra.entries())) {
    if ((w.houseExtras ?? []).some((h) => h.name === name)) continue;
    const ex = (p.rates[w.service]?.extras ?? p.extras).find((e) => e.name === name) ?? p.extras.find((e) => e.name === name);
    if (!ex) continue;
    lines.push({ name, description: label.extraDesc(rooms.join(", ")), quantity: rooms.length, rate: ex.price, discount: 0, discount_type: "percent", amount: Math.round(ex.price * rooms.length * 100) / 100 });
  }
  return { lines, total: Math.round(lines.reduce((a, l) => a + l.amount, 0) * 100) / 100 };
}

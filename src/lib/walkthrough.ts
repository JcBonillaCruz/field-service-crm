import type { CleaningPrices } from "@/lib/cleaning-prices";
import { emptyRate, servicePrice } from "@/lib/cleaning-prices";

// =====================================================================
// Paso 7.2 · Revisión de la casa antes de cotizar (walkthrough) — solo Limpieza.
// Cada cuarto: nivel de suciedad, extras que necesita, nota y fotos.
// Lo marcado sugiere el servicio (muchos cuartos "pesados" → Deep) y los renglones de la cotización.
// =====================================================================
export const ROOM_KINDS = ["kitchen", "bathroom", "bedroom", "living", "dining", "laundry", "office", "garage", "hallway", "other"] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];
export type Level = "light" | "medium" | "heavy";
export type Room = { id: string; kind: RoomKind; name: string; level: Level | null; extras: string[]; note: string; photos: string[] };
export type WalkLine = { name: string; description: string; quantity: number; rate: number; discount: number; discount_type: "percent" | "flat"; amount: number };
export type Walkthrough = {
  id: string; company_id: string; customer_id: string | null; address_id: string | null; customer_name: string; site_label: string | null;
  service: string; sqft: number; beds: number; baths: number; rooms: Room[]; notes: string | null;
  suggested_lines: WalkLine[]; suggested_total: number; quote_id: string | null;
  created_by_name: string | null; created_at: string; updated_at: string;
};
export const WALK_SELECT = "id, company_id, customer_id, address_id, customer_name, site_label, service, sqft, beds, baths, rooms, notes, suggested_lines, suggested_total, quote_id, created_by_name, created_at, updated_at";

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
  const heavy = rooms.filter((r) => r.level === "heavy");
  return heavy.length >= 2 || heavy.some((r) => r.kind === "kitchen" || r.kind === "bathroom") ? "deep" : null;
}

// Renglones sugeridos para la cotización: el servicio (por tamaño) + cada extra marcado (cantidad = cuartos que lo piden)
export function walkLines(p: CleaningPrices, w: { service: string; sqft: number; beds: number; baths: number; rooms: Room[] }, label: {
  service: string; size: string; summary: string; extraDesc: (rooms: string) => string;
}): { lines: WalkLine[]; total: number } {
  const rate = p.rates[w.service] ?? emptyRate();
  const svc = servicePrice(rate, { sqft: w.sqft, beds: w.beds, baths: w.baths });
  const lines: WalkLine[] = [{ name: label.service, description: [label.size, label.summary].filter(Boolean).join(" · "), quantity: 1, rate: svc, discount: 0, discount_type: "percent", amount: svc }];
  const byExtra = new Map<string, string[]>();
  for (const r of w.rooms) for (const x of r.extras) byExtra.set(x, [...(byExtra.get(x) ?? []), r.name]);
  for (const [name, rooms] of Array.from(byExtra.entries())) {
    const ex = p.extras.find((e) => e.name === name);
    if (!ex) continue;
    lines.push({ name, description: label.extraDesc(rooms.join(", ")), quantity: rooms.length, rate: ex.price, discount: 0, discount_type: "percent", amount: Math.round(ex.price * rooms.length * 100) / 100 });
  }
  return { lines, total: Math.round(lines.reduce((a, l) => a + l.amount, 0) * 100) / 100 };
}

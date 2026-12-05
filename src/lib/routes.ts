// =====================================================================
// Paso 11.3 · Rutas optimizadas (todos los módulos)
// Motor propio y gratis: con las coordenadas que ya guardamos de cada dirección
// calcula millas y minutos de manejo y busca el orden más corto.
//  · Sin llave: distancia en línea recta × 1.3 (las calles no van derecho) a ~30 mph.
//  · Con ORS_API_KEY (OpenRouteService, llave gratis): millas y minutos reales de manejo y la línea por las calles.
// Este archivo no usa nada del navegador ni del servidor: lo usan los dos.
// =====================================================================

export type Pt = { lat: number; lng: number };
export type StartKind = "home" | "shop" | "other" | "first_job";
export type EndKind = "same" | "home" | "shop" | "other" | "last_job";
export type RoutePoints = {
  user_id: string; start_kind: StartKind; start_address: string | null; start_lat: number | null; start_lng: number | null;
  end_kind: EndKind; end_address: string | null; end_lat: number | null; end_lng: number | null;
  home_address: string | null; home_lat: number | null; home_lng: number | null;
};
export type Shop = { address: string | null; lat: number | null; lng: number | null };
export type Place = Pt & { kind: StartKind | EndKind; label: string };

export type PlanStop = {
  visit_id: string; job_id: string; number: string; customer_name: string; title: string | null; address: string;
  lat: number; lng: number; dur_min: number; window_min: number;
  old_start: string; old_end: string; new_start: string; new_end: string;
  drive_min: number; miles: number;           // manejo para llegar a esta parada
  confirmed: boolean;                         // el cliente ya confirmó esa hora
  techs: string[];                            // todos los colaboradores del trabajo (para avisarles)
};
export type FixedStop = { visit_id: string; customer_name: string; status: string; start: string; end: string; lat: number | null; lng: number | null };
export type SkippedStop = { visit_id: string; job_id: string; customer_name: string; why: "no_coords" | "other_lead"; lead_name?: string };
export type Plan = {
  key: string;                                // `${user_id}|${day}`
  user_id: string; day: string;               // YYYY-MM-DD
  start: Place | null; end: Place | null;
  stops: PlanStop[]; fixed: FixedStop[]; skipped: SkippedStop[];
  before: { miles: number; min: number }; after: { miles: number; min: number };
  geometry: [number, number][];               // [lat, lng] por las calles (ORS) o en línea recta
  engine: "basic" | "ors";
  changed: boolean;                           // el orden o alguna hora cambia
  noStart: boolean;                           // la persona no tiene punto de inicio guardado
};

// ---------- Distancias ----------
const R_MI = 3958.8;
export function crowMiles(a: Pt, b: Pt) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const ROAD_FACTOR = 1.3;
export const AVG_MPH = 30;
// Matriz básica: millas y minutos aproximados entre todos los puntos
export function basicMatrix(pts: Pt[]) {
  const miles = pts.map((a) => pts.map((b) => crowMiles(a, b) * ROAD_FACTOR));
  const mins = miles.map((row) => row.map((m) => (m < 0.05 ? 0 : (m / AVG_MPH) * 60 + 2)));
  return { miles, mins };
}

// ---------- Orden más corto ----------
// nodes: índices de las paradas en la matriz; start / end: índice del punto de salida / regreso (o null = sin punto)
export function bestOrder(cost: number[][], nodes: number[], start: number | null, end: number | null): number[] {
  if (nodes.length <= 1) return [...nodes];
  const total = (p: number[]) => {
    let c = start !== null ? cost[start][p[0]] : 0;
    for (let i = 1; i < p.length; i++) c += cost[p[i - 1]][p[i]];
    return c + (end !== null ? cost[p[p.length - 1]][end] : 0);
  };
  // Pocas paradas: se prueban todas las combinaciones (exacto)
  if (nodes.length <= 8) {
    let best = [...nodes], bestC = total(best);
    const perm = (arr: number[], k: number) => {
      if (k === arr.length) { const c = total(arr); if (c < bestC - 1e-9) { bestC = c; best = [...arr]; } return; }
      for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; perm(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; }
    };
    perm([...nodes], 0);
    return best;
  }
  // Muchas paradas: vecino más cercano desde cada primera parada posible + mejoras 2-opt y mover una parada
  let best: number[] = [], bestC = Infinity;
  const firsts = start !== null ? [null] : nodes;
  for (const f of firsts) {
    const left = new Set(nodes);
    const p: number[] = [];
    let cur = start;
    if (f !== null) { p.push(f); left.delete(f); cur = f; }
    while (left.size) {
      let pick = -1, pc = Infinity;
      left.forEach((n) => { const c = cur === null ? 0 : cost[cur][n]; if (c < pc) { pc = c; pick = n; } });
      p.push(pick); left.delete(pick); cur = pick;
    }
    improve(p, total);
    const c = total(p);
    if (c < bestC) { bestC = c; best = p; }
  }
  return best;
}
function improve(p: number[], total: (p: number[]) => number) {
  let better = true, guard = 0;
  while (better && guard++ < 200) {
    better = false;
    const base = total(p);
    for (let i = 0; i < p.length - 1 && !better; i++) {
      for (let k = i + 1; k < p.length && !better; k++) {
        const q = [...p.slice(0, i), ...p.slice(i, k + 1).reverse(), ...p.slice(k + 1)];
        if (total(q) < base - 1e-9) { p.splice(0, p.length, ...q); better = true; }
      }
    }
    for (let i = 0; i < p.length && !better; i++) {
      for (let j = 0; j < p.length && !better; j++) {
        if (i === j) continue;
        const q = [...p]; const [x] = q.splice(i, 1); q.splice(j, 0, x);
        if (total(q) < base - 1e-9) { p.splice(0, p.length, ...q); better = true; }
      }
    }
  }
}

// ---------- Horas nuevas ----------
const MIN = 60000;
export const roundUp5 = (ms: number) => Math.ceil(ms / (5 * MIN)) * 5 * MIN;

// ---------- Textos ----------
export const fmtMiles = (m: number) => `${m < 10 ? Math.round(m * 10) / 10 : Math.round(m)} mi`;
export function fmtDrive(min: number, es = false) {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// Google Maps con todas las paradas en orden (gratis, sin llave). En el celular Google acepta hasta 9 paradas intermedias.
export function googleRouteUrl(origin: Pt | string | null, stops: (Pt | string)[], dest: Pt | string | null) {
  const s = (x: Pt | string) => (typeof x === "string" ? x : `${x.lat},${x.lng}`);
  const list = [...stops];
  if (!list.length) return null;
  const finalDest = dest ?? list.pop()!;
  const way = list.slice(0, 9);
  const q = new URLSearchParams({ api: "1", destination: s(finalDest), travelmode: "driving" });
  if (origin) q.set("origin", s(origin));
  if (way.length) q.set("waypoints", way.map(s).join("|"));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

// Punto de salida y regreso de una persona según lo que eligió
export function resolvePoints(p: RoutePoints | null, shop: Shop, labels: { home: string; shop: string; other: string }) {
  const pt = (lat: number | null | undefined, lng: number | null | undefined) => (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) ? { lat: Number(lat), lng: Number(lng) } : null);
  const shopPt = pt(shop.lat, shop.lng);
  const homePt = pt(p?.home_lat, p?.home_lng);
  const kind = p?.start_kind ?? "shop";
  let start: Place | null = null;
  if (kind === "shop" && shopPt) start = { ...shopPt, kind, label: labels.shop };
  else if (kind === "home" && homePt) start = { ...homePt, kind, label: labels.home };
  else if (kind === "other") { const o = pt(p?.start_lat, p?.start_lng); if (o) start = { ...o, kind, label: p?.start_address || labels.other }; }
  const ek = p?.end_kind ?? "same";
  let end: Place | null = null;
  if (ek === "same") end = start ? { ...start, kind: "same" } : null;
  else if (ek === "shop" && shopPt) end = { ...shopPt, kind: ek, label: labels.shop };
  else if (ek === "home" && homePt) end = { ...homePt, kind: ek, label: labels.home };
  else if (ek === "other") { const o = pt(p?.end_lat, p?.end_lng); if (o) end = { ...o, kind: ek, label: p?.end_address || labels.other }; }
  // Sin punto de inicio guardado (y no eligió "primer trabajo"): se arranca en el primer trabajo
  const noStart = kind !== "first_job" && !start;
  return { start, end, noStart };
}

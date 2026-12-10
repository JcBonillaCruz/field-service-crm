// =====================================================================
// Paso 5.9 / 11.3 · Coordenadas gratis, sin llave ni tarjeta:
//   1. U.S. Census Geocoder (direcciones de Estados Unidos).
//   2. Nominatim de OpenStreetMap (respaldo y otros países). Máximo 1 consulta por segundo.
// =====================================================================
// null = el servicio respondió y no la encontró · "fail" = el servicio no respondió (no se marca nada; se intenta después)
export type Hit = { lat: number; lng: number } | null | "fail";
const UA = "BrightPro/1.0 (+https://brightproapp.com)";
export const isUS = (c: string | null) => !c || /^(us|usa|u\.s\.|u\.s\.a\.|united states|united states of america|estados unidos)$/i.test(c.trim());
export const okPoint = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string, ms: number): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: ctl.signal, cache: "no-store" });
    return r.ok ? await r.json() : undefined;
  } catch { return undefined; } finally { clearTimeout(t); }
}

export async function census(line: string): Promise<Hit> {
  const j = await getJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(line)}&benchmark=Public_AR_Current&format=json`, 9000) as
    { result?: { addressMatches?: { coordinates?: { x?: number; y?: number } }[] } } | undefined;
  if (!j?.result) return "fail";
  const c = j?.result?.addressMatches?.[0]?.coordinates;
  const lat = Number(c?.y), lng = Number(c?.x);
  return c && okPoint(lat, lng) ? { lat, lng } : null;
}
let lastNominatim = 0;
export async function nominatim(line: string): Promise<Hit> {
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastNominatim = Date.now();
  const j = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(line)}`, 9000) as { lat?: string; lon?: string }[] | undefined;
  if (!Array.isArray(j)) return "fail";
  const lat = Number(j?.[0]?.lat), lng = Number(j?.[0]?.lon);
  return j[0] && okPoint(lat, lng) ? { lat, lng } : null;
}


// Una dirección escrita en una sola línea (casa, taller u otra). null = no se encontró · "fail" = el buscador no respondió.
export async function geocodeLine(line: string): Promise<Hit> {
  const q = line.trim();
  if (q.length < 5) return null;
  const us = !/,\s*(mexico|méxico|canada|guatemala|honduras|el salvador|colombia)\s*$/i.test(q);
  const first: Hit = us ? await census(q) : null;
  if (first && first !== "fail") return first;
  const second = await nominatim(us && !/\b(usa|united states)\b/i.test(q) ? `${q}, USA` : q);
  if (second && second !== "fail") return second;
  return first === "fail" && second === "fail" ? "fail" : null;
}

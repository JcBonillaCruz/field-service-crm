import { unstable_cache } from "next/cache";

// =====================================================================
// Paso M.3c · Lluvia por día (solo servidor). National Weather Service (api.weather.gov): el servicio oficial de EE. UU.,
// gratis, sin llave y sin cuenta. Da la probabilidad de lluvia hora por hora hasta 7 días. Es PRONÓSTICO, no lluvia en vivo.
// Se guarda una hora por zona (2 decimales ≈ 1 km) y sirve para todas las compañías de ahí. Si no contesta: null y la pantalla sigue igual.
// =====================================================================
export type DayRain = { pct: number; from: number | null; to: number | null; storm: boolean; hi: number | null }; // de las horas de trabajo; from/to = horas con 50 % o más
export const RAIN_PCT = 50;
type Hour = { d: string; h: number; p: number; f: number | null; s: boolean };

async function nws<T>(url: string): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "BrightPro (brightproapp.com)", Accept: "application/geo+json" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (r.ok) return (await r.json()) as T;
      last = new Error(`NWS ${r.status}`);
      if (r.status === 404) break; // fuera de EE. UU.
    } catch (e) { last = e; }
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  throw last;
}
const place = unstable_cache(async (lat: string, lng: string) => (await nws<{ properties: { forecastHourly: string } }>(`https://api.weather.gov/points/${lat},${lng}`)).properties.forecastHourly, ["nws-point"], { revalidate: 604800 });
const hours = unstable_cache(async (lat: string, lng: string): Promise<{ at: string; list: Hour[] }> => {
  const url = await place(lat, lng);
  if (!/^https:\/\/api\.weather\.gov\//.test(url)) throw new Error("NWS url");
  type P = { startTime: string; temperature: number | null; temperatureUnit?: string; shortForecast?: string; probabilityOfPrecipitation?: { value: number | null } };
  const j = await nws<{ properties: { periods: P[] } }>(url);
  // startTime ya viene en la hora local del lugar: 2026-12-28T13:00:00-06:00
  return { at: new Date().toISOString(), list: j.properties.periods.map((p) => ({ d: p.startTime.slice(0, 10), h: Number(p.startTime.slice(11, 13)), p: p.probabilityOfPrecipitation?.value ?? 0, f: p.temperature, s: /thunder/i.test(p.shortForecast ?? "") })) };
}, ["nws-hours"], { revalidate: 3600 });

export function rainByDay(list: Hour[], open: number, close: number): Record<string, DayRain> {
  const out: Record<string, DayRain> = {};
  for (const x of list) {
    if (x.h < open || x.h >= close) continue;
    const d = (out[x.d] ??= { pct: 0, from: null, to: null, storm: false, hi: null });
    d.pct = Math.max(d.pct, x.p);
    if (x.f != null) d.hi = Math.max(d.hi ?? -99, x.f);
    if (x.p >= RAIN_PCT) { d.from ??= x.h; d.to = x.h + 1; if (x.s) d.storm = true; }
  }
  return out;
}
export async function rainFor(lat: number, lng: number, open: number, close: number): Promise<{ at: string; days: Record<string, DayRain> } | null> {
  try {
    const r = await hours(String(Math.round(lat * 100) / 100), String(Math.round(lng * 100) / 100));
    return { at: r.at, days: rainByDay(r.list, open, close > open ? close : 24) };
  } catch (e) { console.error("weather", (e as Error)?.message); return null; }
}

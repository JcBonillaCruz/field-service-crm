import { unstable_cache } from "next/cache";
import type { Alert, DayWx, HourWx, NowWx, Sky, Wx } from "@/lib/weather";
import { RAIN_PCT } from "@/lib/weather";

// =====================================================================
// Paso M.3c · El tiempo (solo servidor). National Weather Service (api.weather.gov): el servicio oficial de EE. UU., gratis y sin llave.
//  · Ahora: lo que mide la estación más cercana (casi todas reportan cada hora; con mal tiempo, más seguido).
//  · Alertas activas de esa zona (tormenta severa, inundación…).
//  · Pronóstico hora por hora, hasta 7 días.
// Se guarda un rato por zona (2 decimales ≈ 1 km) y sirve para todas las compañías de ahí. Si algo no contesta, sale lo demás.
// =====================================================================
type Hour = { d: string; h: number; p: number; f: number | null; sky: Sky; night: boolean };
export function skyOf(text: string | null | undefined): Sky {
  const x = (text ?? "").toLowerCase();
  return /thunder|tornado/.test(x) ? "storm" : /snow|sleet|ice|flurr|freezing|wintry/.test(x) ? "snow" : /rain|drizzle|shower/.test(x) ? "rain" : /fog|mist|haze|smoke/.test(x) ? "fog"
    : /mostly cloudy|overcast|^cloudy/.test(x) ? "cloudy" : /partly|few clouds|scattered|broken|mostly (sunny|clear)/.test(x) ? "partly" : /cloud/.test(x) ? "cloudy" : "clear";
}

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
type Point = { hourly: string; stations: string; city: string };
const api = (u: string) => { if (!/^https:\/\/api\.weather\.gov\//.test(u)) throw new Error("NWS url"); return u; };
const point = unstable_cache(async (lat: string, lng: string): Promise<Point> => {
  const { properties: p } = await nws<{ properties: { forecastHourly: string; observationStations: string; relativeLocation?: { properties?: { city?: string; state?: string } } } }>(`https://api.weather.gov/points/${lat},${lng}`);
  const l = p.relativeLocation?.properties;
  return { hourly: api(p.forecastHourly), stations: api(p.observationStations), city: [l?.city, l?.state].filter(Boolean).join(", ") };
}, ["nws-point-2"], { revalidate: 604800 });
const hours = unstable_cache(async (url: string): Promise<Hour[]> => {
  type P = { startTime: string; isDaytime?: boolean; temperature: number | null; shortForecast?: string; probabilityOfPrecipitation?: { value: number | null } };
  const j = await nws<{ properties: { periods: P[] } }>(url);
  // startTime ya viene en la hora local del lugar: 2026-12-28T13:00:00-06:00
  return j.properties.periods.map((p) => ({ d: p.startTime.slice(0, 10), h: Number(p.startTime.slice(11, 13)), p: p.probabilityOfPrecipitation?.value ?? 0, f: p.temperature, sky: skyOf(p.shortForecast), night: p.isDaytime === false }));
}, ["nws-hours-2"], { revalidate: 1800 });
const stationIds = unstable_cache(async (url: string) => (await nws<{ features: { properties: { stationIdentifier: string } }[] }>(url)).features.slice(0, 4).map((f) => f.properties.stationIdentifier), ["nws-stations"], { revalidate: 604800 });
// La primera estación cercana con temperatura y medida hace menos de 2 horas
const observed = unstable_cache(async (url: string): Promise<NowWx | null> => {
  for (const id of await stationIds(url)) {
    if (!/^[A-Z0-9]{3,10}$/i.test(id)) continue;
    const o = await nws<{ properties: { timestamp: string; textDescription?: string; icon?: string | null; temperature?: { value: number | null } } }>(`https://api.weather.gov/stations/${id}/observations/latest`).then((r) => r.properties, () => null);
    if (o?.temperature?.value == null || Date.now() - Date.parse(o.timestamp) > 2 * 3600000) continue;
    return { f: Math.round((o.temperature.value * 9) / 5 + 32), sky: skyOf(o.textDescription), night: /\/night\//.test(o.icon ?? ""), at: o.timestamp, measured: true };
  }
  return null;
}, ["nws-now"], { revalidate: 300 });
const alertsAt = unstable_cache(async (lat: string, lng: string): Promise<Alert[]> => {
  const j = await nws<{ features: { properties: { event: string; severity?: string; ends?: string | null; expires?: string | null } }[] }>(`https://api.weather.gov/alerts/active?point=${lat},${lng}`);
  const seen = new Set<string>();
  return j.features.map((f) => ({ event: f.properties.event, severe: /Severe|Extreme/.test(f.properties.severity ?? ""), ends: f.properties.ends ?? f.properties.expires ?? null })).filter((a) => !seen.has(a.event) && Boolean(seen.add(a.event))).slice(0, 4);
}, ["nws-alerts"], { revalidate: 120 });

const RANK: Sky[] = ["clear", "partly", "fog", "cloudy", "rain", "snow", "storm"];
export function byDay(list: Hour[], open: number, close: number): Record<string, DayWx> {
  const out: Record<string, DayWx> = {};
  for (const x of list) {
    const d = (out[x.d] ??= { pct: null, from: null, to: null, storm: false, hi: null, lo: null, sky: "clear" });
    if (x.f != null) { d.hi = Math.max(d.hi ?? -99, x.f); d.lo = Math.min(d.lo ?? 199, x.f); }
    if (x.h < open || x.h >= close) continue; // la lluvia solo cuenta en horas de trabajo
    d.pct = Math.max(d.pct ?? 0, x.p);
    if (x.p >= RAIN_PCT) { d.from ??= x.h; d.to = x.h + 1; if (x.sky === "storm") d.storm = true; }
  }
  // El dibujo del día: lluvia solo si es probable; si no, cómo estará el cielo a media jornada
  for (const [k, d] of Object.entries(out)) {
    const l = list.filter((x) => x.d === k), work = l.filter((x) => x.h >= open && x.h < close), use = work.length ? work : l;
    const wet = use.filter((x) => x.p >= RAIN_PCT).sort((a, b) => RANK.indexOf(b.sky) - RANK.indexOf(a.sky))[0];
    const dry = use.map((x) => (["rain", "storm", "snow"].includes(x.sky) ? "cloudy" : x.sky) as Sky);
    d.sky = wet ? (RANK.indexOf(wet.sky) >= 4 ? wet.sky : "rain") : dry[Math.floor(dry.length / 2)] ?? "clear";
  }
  return out;
}
export async function weatherFor(lat: number, lng: number, open: number, close: number): Promise<Omit<Wx, "src"> | null> {
  const a = String(Math.round(lat * 100) / 100), b = String(Math.round(lng * 100) / 100);
  const log = (e: unknown) => { console.error("weather", (e as Error)?.message); return null; };
  const p = await point(a, b).catch(log);
  if (!p) return null;
  const [list, seen, alerts] = await Promise.all([hours(p.hourly).catch(log), observed(p.stations).catch(log), alertsAt(a, b).catch(log)]);
  if (!list && !seen) return null;
  const next: HourWx[] = (list ?? []).slice(0, 10).map(({ h, p: pct, f, sky, night }) => ({ h, pct, f, sky, night }));
  const first = next[0]; // sin medida de la estación, lo pronosticado para esta hora
  const now: NowWx | null = seen ?? (first?.f != null ? { f: first.f, sky: first.sky, night: first.night, at: new Date().toISOString(), measured: false } : null);
  return { city: p.city, now, next, alerts: alerts ?? [], days: list ? byDay(list, open, close > open ? close : 24) : {} };
}

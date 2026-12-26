// Paso M.3c · El tiempo: tipos que comparten el servidor y la pantalla
export type Sky = "clear" | "partly" | "cloudy" | "fog" | "rain" | "storm" | "snow";
export type NowWx = { f: number; sky: Sky; night: boolean; at: string; measured: boolean }; // measured = lo midió la estación; si no, es el pronóstico de esta hora
export type HourWx = { h: number; pct: number; f: number | null; sky: Sky; night: boolean };
export type DayWx = { pct: number | null; from: number | null; to: number | null; storm: boolean; hi: number | null; lo: number | null; sky: Sky }; // pct, from y to: solo horas de trabajo
export type Alert = { event: string; severe: boolean; ends: string | null };
export type WxPlace = "shop" | "company" | "customer" | "connection";
export type Wx = { city: string; src: WxPlace; now: NowWx | null; next: HourWx[]; alerts: Alert[]; days: Record<string, DayWx> };
export const RAIN_PCT = 50;

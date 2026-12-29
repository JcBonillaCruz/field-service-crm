import { SeoKind, SeoTask, shiftDay } from "@/lib/seo";
import type { ScanRow } from "@/lib/seo-data";
import { miles } from "@/lib/seo-local";

// =====================================================================
// Paso M.5f · Auditoría en vivo: tipos y cuentas (sin red ni base).
//  - Los pesos son los mismos de seo_exam_total en la base. Lo que no se verificó (null) no cuenta y su peso se reparte.
//  - Las metas salen de los puntos de cada arreglo: por eso la suma siempre cuadra. Son una meta, nunca una promesa.
// =====================================================================
export const PARTS = ["map", "gbp", "reviews", "activity", "web", "trust"] as const;
export type PartKey = (typeof PARTS)[number];
export const WEIGHT: Record<PartKey, number> = { map: 25, gbp: 20, reviews: 20, activity: 15, web: 10, trust: 10 };
export const AREAS = ["gbp", "web", "map", "rivals", "cites", "ai"] as const; // lo que se escoge revisar
export type AreaKey = (typeof AREAS)[number];
export const GROUPS = ["gbp", "web", "reviews", "rivals", "cites", "map", "ai"] as const; // cómo se junta "Todo lo que revisó"
export type GroupKey = (typeof GROUPS)[number];
export const STAGES = [3, 10, 15, 30] as const;
export type StageDay = (typeof STAGES)[number];
export type Impact = "high" | "medium" | "low";
export type CheckState = "ok" | "warn" | "bad" | "na";
export const VS = ["reviews", "rating", "categories", "photos", "posts", "pages"] as const;
export type VsKey = (typeof VS)[number];

export type Find = { id: string; area: PartKey; group: GroupKey; sev: "bad" | "warn"; title: string; where: string; now: string; put: string; why?: string; impact: Impact; min?: number; src?: string; url?: string; stage: StageDay; pts: number; task: { es?: string; en?: string }; copy?: string; when?: WhenKey; whenWhy?: string; plain?: { es?: string; en?: string } };
// Paso M.5f2 · Cambios de la ficha: se puede hoy, mejor otro día (para no hacer muchos juntos) o primero hay que confirmarlo con el dueño
export const WHENS = ["now", "wait", "ask"] as const;
export type WhenKey = (typeof WHENS)[number];
// Una palabra que se quiere posicionar: dónde sale, qué ya está bien, qué falta y por dónde empezar
export type Target = { k: string; rank: number | null; best?: number; say: string; good: string[]; miss: string[]; first?: string; finds: string[] };
export type ExamOpts = { targets: string[]; owner: boolean; scan: boolean };
export type Check = { group: GroupKey; item: string; state: CheckState; found?: string; url?: string };
export type Redo = { id: string; title: string; ok: boolean; found?: string };
export type Scores = Partial<Record<PartKey, number | null>>;
export type ExamData = { head: string; sum: string; word?: string; scores: Partial<Record<PartKey, { s: number | null; why?: string }>>; vs: { k: VsKey; us: number; top: number }[]; finds: Find[]; checks: Check[]; redo: Redo[]; ask: string[]; back?: string[]; targets?: Target[]; client?: { es?: string; en?: string } }; // client y plain (M.5f3): en palabras del dueño, en los dos idiomas, para su PDF
export type PastExam = { id: string; at: string; day: string; score: number; goal: number; scores: Scores; targets?: { k: string; rank: number | null }[] | null; finds: { id: string; title: string; area: PartKey }[] | null };
export type ExamTask = SeoTask & { fid: string };
export type ExamFull = { today: string; boss: boolean; exam: { id: string; company_id: string; client_id: string; client: string; at: string; day: string; by: string | null; score: number; goal: number; data: ExamData; confirmed: Record<string, { by: string; at: string }>; areas: AreaKey[]; last: boolean }; past: PastExam[]; tasks: ExamTask[] };
export type OpenExam = { id: string; at: string; seen: string | null; by: string | null };
export type ExamClient = { id: string; name: string; web: string | null; address: string | null; gsc: boolean; ga4: boolean; lf: string | null; words: number; site: string | null; open: OpenExam | null; targets?: string[]; known?: string[] };
export type ExamRow = { id: string; client_id: string; client: string; at: string; score: number; n: number; ok: number; by: string | null };
export type ExamHomeData = { today: string; ai: boolean; boss: boolean; clients: ExamClient[]; exams: ExamRow[] };

// ---------- Cuentas ----------
export const totalOf = (s: Scores): number | null => { let a = 0, w = 0; for (const k of PARTS) { const x = s[k]; if (x === null || x === undefined) continue; a += x * WEIGHT[k]; w += WEIGHT[k]; } return w ? Math.round(a / w) : null; };
export const scoresOf = (d: ExamData): Scores => Object.fromEntries(PARTS.map((k) => [k, d.scores[k]?.s ?? null]));
// Cómo quedan las 6 si se hace todo lo que toca hasta ese día
export const after = (d: ExamData, day: number): Scores => { const s = scoresOf(d); return Object.fromEntries(PARTS.map((k) => { const x = s[k]; return [k, x === null || x === undefined ? null : Math.min(100, Math.round(x + d.finds.filter((f) => f.area === k && f.stage <= day).reduce((a, f) => a + f.pts, 0)))]; })); };
export const toneOf = (n: number | null) => (n === null ? "#8fa1ac" : n >= 70 ? "#17803d" : n >= 50 ? "#e8710a" : "#cf1f1f");
export const softOf = (n: number | null) => (n === null ? "#eef3f5" : n >= 70 ? "#e1f0e6" : n >= 50 ? "#fdeadb" : "#fbe3e3");
const KIND: Record<GroupKey, SeoKind> = { gbp: "gbp", web: "web", reviews: "reviews", rivals: "other", cites: "citations", map: "map", ai: "web" };
export const kindOfFind = (f: Find): SeoKind => KIND[f.group] ?? "other";
const IMP: Record<Impact, number> = { high: 0, medium: 1, low: 2 };
export const sortFinds = (l: Find[]) => [...l].sort((a, b) => Number(a.sev === "warn") - Number(b.sev === "warn") || IMP[a.impact] - IMP[b.impact] || b.pts - a.pts || a.stage - b.stage);
// Fecha de cada etapa, contada desde la auditoría. Si ya pasó, hoy; nunca en domingo ni sábado
export const dueOf = (day: string, stage: number, today: string) => { let x = shiftDay(day, stage); const w = new Date(`${x}T12:00:00Z`).getUTCDay(); x = shiftDay(x, w === 6 ? -1 : w === 0 ? -2 : 0); return x < today ? today : x; };
// Qué cambió entre dos auditorías. Si esa parte no se revisó esta vez, no se dice que se arregló.
const NEEDS: Record<PartKey, AreaKey> = { map: "map", gbp: "gbp", reviews: "gbp", activity: "gbp", web: "web", trust: "cites" };
export function diffOf(d: ExamData, areas: AreaKey[], old: PastExam) {
  const was = old.finds ?? [], has = new Set(was.map((f) => f.id)), now = new Set(d.finds.map((f) => f.id)), gone = was.filter((f) => !now.has(f.id)), said = new Map(d.redo.map((r) => [r.id, r.ok]));
  const sure = (f: { id: string; area: PartKey }) => said.get(f.id) ?? areas.includes(NEEDS[f.area]);
  return { fixed: gone.filter(sure), unsure: gone.filter((f) => !sure(f)), same: d.finds.filter((f) => has.has(f.id)), fresh: d.finds.filter((f) => !has.has(f.id)) };
}
// Lugar promedio según qué tan lejos está del centro del escaneo. 0 = no sale entre los primeros 20: cuenta como 21.
export function byDistance(s: Pick<ScanRow, "lat" | "lng">, points: [number, number, number][]): { step: number; rows: { mi: number; n: number }[] } {
  const c: [number, number] = s.lat != null && s.lng != null ? [s.lat, s.lng] : [points.reduce((a, p) => a + p[0], 0) / points.length, points.reduce((a, p) => a + p[1], 0) / points.length];
  const l = points.map((p) => ({ d: miles(c, [p[0], p[1]]), r: p[2] > 0 ? p[2] : 21 })), far = Math.max(...l.map((x) => x.d)), step = Math.max(0.5, Math.round((far / 4) * 2) / 2), m = new Map<number, number[]>();
  for (const x of l) { const k = Math.round(x.d / step); m.set(k, [...(m.get(k) ?? []), x.r]); }
  return { step, rows: Array.from(m).sort((a, b) => a[0] - b[0]).map(([k, r]) => ({ mi: k * step, n: Math.round((r.reduce((a, x) => a + x, 0) / r.length) * 10) / 10 })) };
}

// ---------- Abrir el Claude del usuario con la petición ya escrita (support.claude.com, artículo 14729294) ----------
export const askText = (name: string, id: string, es: boolean, o: ExamOpts) => { const w = o.targets.map((k) => (es ? `«${k}»` : `“${k}”`)).join(", "); return (es
  ? [`Haz la auditoría SEO local en vivo de «${name}» con BrightPro. Empieza con la herramienta seo_audit_start (client_id: ${id}) y sigue sus pasos: revisa Google Maps y la página web en mi Chrome, solo mirando, sin cambiar nada.`,
    w && `Quiero posicionar: ${w}. Dime qué frena a cada una contra los 3 primeros y qué hago primero.`, o.owner && "Entra también a la ficha como dueño, con mi sesión de Google: mira servicios, descripción, productos y publicaciones, y dime qué se puede cambiar hoy y qué no.",
    o.scan && "Haz también escaneos nuevos de esas palabras en Local Falcon. Antes dime cuántos créditos gastan y espera mi sí.", "Al terminar, guárdala con seo_audit_save y dame la nota y el enlace."]
  : [`Run the live local SEO audit for “${name}” with BrightPro. Start with the seo_audit_start tool (client_id: ${id}) and follow its steps: check Google Maps and the website in my Chrome, look only, don't change anything.`,
    w && `I want to rank for: ${w}. Tell me what holds each one back against the top 3 and what to do first.`, o.owner && "Also open the profile as the owner, with my Google session: look at services, description, products and posts, and tell me what can be changed today and what can't.",
    o.scan && "Also run new scans of those keywords in Local Falcon. First tell me how many credits they use and wait for my yes.", "When you finish, save it with seo_audit_save and give me the score and the link."]).filter(Boolean).join(" "); };
export const claudeLink = (text: string) => `claude://claude.ai/new?q=${encodeURIComponent(text)}`;

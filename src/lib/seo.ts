// =====================================================================
// Paso M.5a · Marketing y SEO local: tipos y cuentas que comparten las pantallas.
// Las reglas (qué tareas nacen, el candado de 6 meses, quién puede qué) viven en la base: sql/paso-m.5a-marketing.sql
// =====================================================================
export const KINDS = ["gbp", "web", "citations", "reviews", "map", "report", "other"] as const;
export type SeoKind = (typeof KINDS)[number];
export const STATUSES = ["todo", "doing", "waiting", "review", "done"] as const;
export type SeoStatus = (typeof STATUSES)[number];
export const STATUS_COLOR: Record<SeoStatus, string> = { todo: "#7b8b9a", doing: "#1f4f8f", waiting: "#b45309", review: "#7a3e9d", done: "#17803d" };

export type SeoTask = {
  id: string; client_id: string; client: string; title: string; kind: SeoKind; qty: number; due: string; status: SeoStatus; assignee: string | null;
  approve: boolean; repeat_days: number | null; note: string | null; auto: boolean; waiting_since: string | null; done_at: string | null; month: string;
  sees: boolean; tr: Tr; url: string | null; // Paso M.5b2: si el cliente la ve, su nombre en el otro idioma y el enlace de lo que se terminó
};
export type Tr = { en?: string; es?: string } | null;
// ---------- Paso M.5b2 · Plan por etapas y cronómetro ----------
export type SeoStep = SeoTask & { stage: number; secs: number };
// Los pasos sin id van a nacer del paquete cuando empiece su mes: todavía no se pueden abrir
export type SeoFutureStep = Pick<SeoTask, "title" | "kind" | "qty" | "due" | "repeat_days"> & { id: null; status: "todo"; sees: true; stage: number; secs: 0 };
export type SeoPlanData = {
  today: string; person: string; plan: { start: string; days: number; auto: boolean; names: string[] | null };
  link: { token: string; is_on: boolean; seen_at: string | null; show_now: boolean };
  steps: (SeoStep | SeoFutureStep)[]; now: { task_id: string; who: string | null; mine: boolean }[];
};
export type SeoNow = { task_id: string; title: string; client_id: string; client: string; started_at: string; note: string | null; url: string | null; at: string; before: number; seen: boolean } | null;
export const PLAN_DAYS = [30, 60, 90, 180] as const;
// Primer día de cada etapa (0, 1, 2) y el día siguiente al último (3). Igual que seo_steps en la base.
export const stageStart = (p: { start: string; days: number }, i: number) => shiftDay(p.start, Math.floor((p.days * i) / 3));
export const hm = (secs: number) => { const m = Math.max(1, Math.round(secs / 60)), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`; };
export type SeoClientState = "ok" | "late" | "waiting" | "finished" | "future" | "paused" | "ended";
export type SeoClientRow = { id: string; customer_id: string; name: string; package: string | null; status: "active" | "paused" | "ended"; started_on: string; n: number; done: number; report_due: string | null; report_done: boolean; state: SeoClientState;
  // Tarjeta del cliente: avance por área, lo que hay que mejorar y lo que debe
  late: number; waiting: number; areas: { k: SeoKind; n: number; done: number }[]; owed: number; owed_late: boolean; next_bill: string | null; no_nap: NapKey[]; no_access: number; no_category: boolean;
  audit?: { id: string; score: number; at: string; n: number } | null }; // Paso M.5f: la última auditoría y cuánto falta por arreglar
export type SeoAlert = { k: "reply" | "overdue" | "waiting" | "bill" | "category"; client_id: string; client: string; detail: string | null; d: string; ref: string };
export type SeoDeskData = {
  today: string; tasks: SeoTask[]; alerts: SeoAlert[]; clients: SeoClientRow[];
  counts: { today: number; late: number; waiting: number; waiting_days: number; reports: number; report_due: string | null; mrr: number };
};
export type SeoBoard = { today: string; month: string; tasks: SeoTask[] };

// ---------- Paquetes ----------
export type When = "weekday" | "every" | "week" | "day";
export type PkgTask = { id: string; title: string; kind: SeoKind; qty: number; when: When; n: number; who: string | null; approve: boolean; tr?: Tr };
export type SeoPackage = { id: string; name: string; price: number; tasks: PkgTask[]; clients: number };
export const newTaskId = () => crypto.randomUUID().slice(0, 13);
export const blankPkgTask = (): PkgTask => ({ id: newTaskId(), title: "", kind: "gbp", qty: 1, when: "week", n: 1, who: null, approve: false });
// Ejemplos para empezar (los nombres salen de messages → seo.ex.*). El precio lo pone cada agencia.
type Ex = [key: string, kind: SeoKind, qty: number, when: When, n: number, approve?: boolean];
export const EXAMPLES: { key: string; tasks: Ex[] }[] = [
  { key: "basic", tasks: [["post", "gbp", 2, "weekday", 1, true], ["reviews", "reviews", 1, "every", 2], ["citations", "citations", 5, "week", 1], ["report", "report", 1, "day", 5]] },
  { key: "growth", tasks: [["post", "gbp", 4, "weekday", 1, true], ["reviews", "reviews", 1, "every", 2], ["citations", "citations", 10, "week", 1], ["city", "web", 1, "day", 12, true], ["scan", "map", 1, "day", 30], ["report", "report", 1, "day", 5]] },
  { key: "web", tasks: [["site", "web", 1, "week", 2, true], ["post", "gbp", 4, "weekday", 1, true], ["service", "web", 2, "day", 15, true], ["citations", "citations", 10, "week", 1], ["report", "report", 1, "day", 5]] },
];
// Arranque de un cliente nuevo: semana contada desde el día en que empieza
export const FIRST_MONTH: { key: string; kind: SeoKind; week: number }[] = [
  { key: "gbp", kind: "gbp", week: 1 }, { key: "nap", kind: "citations", week: 1 }, { key: "scan", kind: "map", week: 1 }, { key: "words", kind: "map", week: 2 },
  { key: "cites", kind: "citations", week: 3 }, { key: "pages", kind: "web", week: 4 }, { key: "ask", kind: "reviews", week: 4 },
];

// ---------- Ficha ----------
export const NAP_KEYS = ["name", "address", "phone", "web", "hours", "areas"] as const;
export type NapKey = (typeof NAP_KEYS)[number];
export const ACCESS_KEYS = ["gbp", "gsc", "ga4", "wp", "host"] as const;
export type AccessKey = (typeof ACCESS_KEYS)[number];
export type AccessState = "no" | "asked" | "yes" | "admin";
export type SeoClientFull = {
  today: string;
  client: { id: string; company_id: string; customer_id: string; package_id: string | null; subscription_id: string | null; owner_id: string | null; status: SeoClientRow["status"]; started_on: string;
    nap: Partial<Record<NapKey, string>>; categories: { main?: string; extra?: string[] }; category_changed_on: string | null; access: Partial<Record<AccessKey, { s: AccessState; on: string }>> };
  customer: { id: string; name: string; language: string | null; phone: string | null; email: string | null; first?: string | null; last?: string | null; number?: string | null };
  package: string | null; board: SeoTask[]; audit?: { id: string; score: number; goal: number; at: string; head: string; n: number } | null;
  activity: { id: number; what: string; detail: string | null; who: string | null; at: string }[];
  subs: SeoSub[];
  invoices: { id: string; number: string; date: string; due_date: string | null; status: string; total: number; amount_paid: number; written_off: number }[];
};
export type SeoSub = { id: string; number: string; name: string; total: number; every: number; unit: "week" | "month" | "year"; status: string; next: string | null };
export type SeoMember = { user_id: string; full_name: string; initials: string; color: string; avatar_url: string | null; role: string };

// ---------- Fechas "2027-01-04" sin zona horaria ----------
const at = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`);
export const dayDiff = (a: string, b: string) => Math.round((at(a).getTime() - at(b).getTime()) / 864e5); // a − b
export const shiftMonth = (m: string, n: number) => { const d = at(`${m.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
export const shiftDay = (x: string, n: number) => { const d = at(x); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Seis meses después, igual que Postgres: 31 de agosto → 28 de febrero
export const lockUntil = (changed: string | null) => {
  if (!changed) return null;
  const d = at(changed), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 6);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.toISOString().slice(0, 10);
};
export const fmtDate = (d: string, tag: string, o: Intl.DateTimeFormatOptions) => at(d).toLocaleDateString(tag, { ...o, timeZone: "UTC" });
export const taskName = (t: Pick<SeoTask, "title" | "qty">) => (t.qty > 1 ? `${t.title} · ${t.qty}` : t.title);
export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
// Orden dentro de una columna: lo más pronto arriba; en "Hecho", lo último que se terminó
export const sortTasks = (l: SeoTask[]) => [...l].sort((a, b) => (a.status === "done" && b.status === "done" ? (b.done_at ?? "").localeCompare(a.done_at ?? "") : a.due.localeCompare(b.due)) || a.title.localeCompare(b.title));

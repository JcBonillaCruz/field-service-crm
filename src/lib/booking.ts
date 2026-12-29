// =====================================================================
// Paso 9 · Reservas en línea: catálogo fijo de campos, plantillas por módulo y horarios.
// No es un "form builder" libre: cada empresa enciende/apaga campos de esta lista,
// decide si son obligatorios, cambia la etiqueta EN/ES y el orden.
// =====================================================================

export type FieldKey = "name" | "phone" | "email" | "zip" | "address" | "service" | "datetime" | "sqft" | "note" | "photos";
export type BookField = { key: FieldKey; show: boolean; required: boolean; label_en: string; label_es: string };
export type BookService = { en: string; es: string; desc_en?: string; desc_es?: string; price?: number | null };
export type BookHours = { days: number[]; start: string; end: string; step: number; min_notice_h: number; max_days: number; blocked: string[] };
export type BookingForm = {
  id: string; company_id: string; slug: string; name: string; kind: string; is_active: boolean;
  fields: BookField[]; services: BookService[]; hours: BookHours;
  title_en: string | null; title_es: string | null; intro_en: string | null; intro_es: string | null;
  thanks_en: string | null; thanks_es: string | null; color: string | null; logo_url: string | null; default_lang: "en" | "es";
  submissions: number; position: number; created_at: string;
};
export const FORM_SELECT = "id, company_id, slug, name, kind, is_active, fields, services, hours, title_en, title_es, intro_en, intro_es, thanks_en, thanks_es, color, logo_url, default_lang, submissions, position, created_at";

// Todo es editable: la empresa decide qué pide y qué es obligatorio.
// La única regla: debe haber al menos un teléfono o un correo obligatorio (si no, no hay cómo contactar al cliente).
export const LOCKED: FieldKey[] = [];
export const canContact = (fields: BookField[]) => fields.some((f) => (f.key === "phone" || f.key === "email") && f.show && f.required);
// En computadora estos campos van a media línea (dos por renglón)
export const HALF: FieldKey[] = ["name", "phone", "email", "zip", "sqft"];

export const FIELD_DEFAULTS: Record<FieldKey, { en: string; es: string }> = {
  name: { en: "Your name", es: "Su nombre" },
  phone: { en: "Phone", es: "Teléfono" },
  email: { en: "Email", es: "Correo electrónico" },
  zip: { en: "ZIP code", es: "Código postal" },
  address: { en: "Service address", es: "Dirección del servicio" },
  service: { en: "What do you need?", es: "¿Qué necesita?" },
  datetime: { en: "Preferred date and time", es: "Fecha y hora preferida" },
  sqft: { en: "Home size (sq ft)", es: "Tamaño de la casa (pies²)" },
  note: { en: "Anything we should know?", es: "¿Algo que debamos saber?" },
  photos: { en: "Photos (optional)", es: "Fotos (opcional)" },
};
export const ALL_KEYS = Object.keys(FIELD_DEFAULTS) as FieldKey[];

const f = (key: FieldKey, show: boolean, required: boolean, en?: string, es?: string): BookField =>
  ({ key, show, required: LOCKED.includes(key) ? true : required, label_en: en ?? FIELD_DEFAULTS[key].en, label_es: es ?? FIELD_DEFAULTS[key].es });

// Pone los campos que falten al final (apagados), así el editor siempre muestra la lista completa
export function completeFields(list: BookField[] | null | undefined): BookField[] {
  const out = (list ?? []).filter((x) => ALL_KEYS.includes(x.key)).map((x) => (LOCKED.includes(x.key) ? { ...x, show: true, required: true } : x));
  for (const k of ALL_KEYS) if (!out.some((x) => x.key === k)) out.push(f(k, false, false));
  return out;
}

export type Template = {
  text?: string; // de dónde sale su nombre en la lista (si no, del kind)
  kind: string; name: string; title_en: string; title_es: string; intro_en: string; intro_es: string;
  fields: BookField[]; services: BookService[]; askTime: boolean;
};

export function templatesFor(module: string): Template[] {
  const emergency: Template = {
    kind: "emergency", name: "Emergency call", title_en: "Emergency service", title_es: "Servicio de emergencia",
    intro_en: "Tell us where you are and we'll call you right back.", intro_es: "Díganos dónde está y le llamamos enseguida.",
    services: [], askTime: false,
    fields: completeFields([f("name", true, true), f("phone", true, true), f("zip", true, true), f("address", true, false), f("note", true, false, "What's going on?", "¿Qué está pasando?")]),
  };
  const hvacService: Template = {
    kind: "service", name: "Book a service", title_en: "Book a service", title_es: "Reserve un servicio",
    intro_en: "Pick what you need and a time that works for you. We'll confirm shortly.", intro_es: "Elija lo que necesita y un horario. Le confirmamos en breve.",
    askTime: true,
    services: [
      { en: "AC / Heating repair", es: "Reparación de A/C o calefacción", desc_en: "Not cooling, not heating, strange noises or leaks. We diagnose and fix it.", desc_es: "No enfría, no calienta, ruidos o fugas. Lo diagnosticamos y lo reparamos." },
      { en: "Tune-up / Maintenance", es: "Mantenimiento (tune-up)", desc_en: "Seasonal check-up so your system runs safely and efficiently.", desc_es: "Revisión de temporada para que su equipo trabaje seguro y eficiente." },
      { en: "New system estimate", es: "Estimado de equipo nuevo", desc_en: "Free visit to quote a new AC, furnace or heat pump.", desc_es: "Visita para cotizar un A/C, calentador o bomba de calor nuevo." },
      { en: "Service call", es: "Llamada de servicio", desc_en: "A technician visits your home to check the problem.", desc_es: "Un técnico visita su casa para revisar el problema." }],
    fields: completeFields([f("name", true, true), f("phone", true, true), f("service", true, true), f("datetime", true, true), f("zip", true, true), f("address", true, true), f("email", true, false), f("note", true, false), f("photos", true, false)]),
  };
  const cleaning: Template = {
    kind: "cleaning", name: "Book a cleaning", title_en: "Book your cleaning", title_es: "Reserve su limpieza",
    intro_en: "Choose the type of cleaning and a day. We'll confirm your price and time.", intro_es: "Elija el tipo de limpieza y el día. Le confirmamos precio y horario.",
    askTime: true,
    services: [
      { en: "Regular cleaning", es: "Limpieza regular", desc_en: "Weekly, every 2 weeks or monthly upkeep of your home.", desc_es: "Mantenimiento semanal, cada 2 semanas o mensual de su casa." },
      { en: "Deep cleaning", es: "Limpieza profunda", desc_en: "Top-to-bottom detail: baseboards, inside appliances, buildup.", desc_es: "Limpieza a detalle: zócalos, dentro de aparatos, suciedad acumulada." },
      { en: "Move-in / Move-out", es: "Mudanza (entrada / salida)", desc_en: "Empty home, ready for the next owner or tenant.", desc_es: "Casa vacía, lista para el siguiente dueño o inquilino." },
      { en: "Airbnb / Short-term rental", es: "Airbnb / renta corta", desc_en: "Turnover cleaning between guests.", desc_es: "Limpieza entre huéspedes." },
      { en: "Office cleaning", es: "Limpieza de oficina", desc_en: "Offices and small commercial spaces.", desc_es: "Oficinas y locales comerciales pequeños." },
      { en: "Post-construction", es: "Después de construcción", desc_en: "Dust and debris removal after a remodel or new build.", desc_es: "Retiro de polvo y residuos después de una remodelación u obra." }],
    fields: completeFields([f("name", true, true), f("phone", true, true), f("service", true, true, "Type of cleaning", "Tipo de limpieza"), f("datetime", true, true), f("address", true, true), f("zip", true, false), f("sqft", true, false), f("email", true, true), f("note", true, false), f("photos", true, false)]),
  };
  const general: Template = {
    kind: "general", name: "Request a quote", title_en: "Request a quote", title_es: "Pida una cotización",
    intro_en: "Send us a few details and we'll get back to you.", intro_es: "Mándenos unos datos y le respondemos.",
    services: [], askTime: true,
    fields: completeFields([f("name", true, true), f("phone", true, true), f("email", true, false), f("zip", true, false), f("service", false, false), f("datetime", true, false), f("note", true, false)]),
  };
  // Paso F.1: agencias de marketing / SEO / diseño web
  const agency: Template = {
    kind: "service", text: "agency", name: "Free SEO audit", title_en: "Get your free SEO audit", title_es: "Pida su auditoría SEO gratis",
    intro_en: "Tell us about your business and we'll show you what to improve on Google.", intro_es: "Cuéntenos de su negocio y le decimos qué mejorar en Google.",
    askTime: true,
    services: [
      { en: "Local SEO (Google Maps)", es: "SEO local (Google Maps)", desc_en: "Show up when people nearby search for your service.", desc_es: "Aparezca cuando lo buscan cerca de usted." },
      { en: "Google Business Profile", es: "Perfil de Google Business", desc_en: "Create, recover or improve your profile.", desc_es: "Crear, recuperar o mejorar su perfil." },
      { en: "Website", es: "Página web", desc_en: "New website or redesign.", desc_es: "Página nueva o rediseño." },
      { en: "Ads", es: "Anuncios", desc_en: "Google or Facebook ads.", desc_es: "Anuncios en Google o Facebook." }],
    fields: completeFields([f("name", true, true), f("phone", true, true), f("email", true, false), f("service", true, true), f("datetime", true, false, "Best time to call you", "Mejor hora para llamarle"), f("note", true, false, "Your business name and website", "Nombre de su negocio y página web")]),
  };
  if (module === "marketing") return [agency, general];
  return module === "cleaning" ? [cleaning, general] : [emergency, hvacService, general];
}

export function defaultHours(s?: { business_days?: number[] | null; day_start?: string | null; day_end?: string | null } | null): BookHours {
  return {
    days: s?.business_days?.length ? s.business_days : [1, 2, 3, 4, 5],
    start: (s?.day_start ?? "08:00").slice(0, 5), end: (s?.day_end ?? "17:00").slice(0, 5),
    step: 60, min_notice_h: 2, max_days: 60, blocked: [],
  };
}
export function normHours(h: Partial<BookHours> | null | undefined): BookHours {
  const d = defaultHours();
  return {
    days: Array.isArray(h?.days) ? h!.days.filter((x) => x >= 0 && x <= 6) : d.days,
    start: typeof h?.start === "string" ? h.start.slice(0, 5) : d.start, end: typeof h?.end === "string" ? h.end.slice(0, 5) : d.end,
    step: Number(h?.step) > 0 ? Number(h!.step) : d.step, min_notice_h: Number.isFinite(Number(h?.min_notice_h)) ? Math.max(0, Number(h!.min_notice_h)) : d.min_notice_h,
    max_days: Number(h?.max_days) > 0 ? Math.min(120, Number(h!.max_days)) : d.max_days, blocked: Array.isArray(h?.blocked) ? h!.blocked.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) : [],
  };
}

export const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "form";

// ---------- Fechas en la zona horaria de la empresa ----------
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
// Minutos que hay que sumarle a la hora local para llegar a UTC en ese momento
function tzOffsetMin(utc: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(utc);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
  return (utc.getTime() - asUtc) / 60000;
}
// "2026-12-10" + 540 (9:00) en America/Chicago → Date en UTC
export function zonedDate(day: string, minute: number, tz: string): Date {
  const [y, mo, d] = day.split("-").map(Number);
  const guess = new Date(Date.UTC(y, mo - 1, d, 0, minute));
  const off = tzOffsetMin(guess, tz);
  const first = new Date(guess.getTime() + off * 60000);
  const off2 = tzOffsetMin(first, tz);
  return off2 === off ? first : new Date(guess.getTime() + off2 * 60000);
}
export function dayInTz(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export const weekdayOf = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const addDay = (day: string, n: number) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

export type Slot = { start: string; end: string; minute: number };
// Días que se pueden elegir (con al menos un horario libre) y los horarios de cada uno
export function bookableDays(h: BookHours, tz: string, now = new Date()) {
  const first = new Date(now.getTime() + h.min_notice_h * 3600000);
  const today = dayInTz(now, tz);
  const out: { day: string; slots: Slot[] }[] = [];
  const s0 = toMin(h.start), e0 = toMin(h.end) || 24 * 60;
  for (let i = 0; i <= h.max_days; i++) {
    const day = addDay(today, i);
    if (!h.days.includes(weekdayOf(day)) || h.blocked.includes(day)) continue;
    const slots: Slot[] = [];
    for (let m = s0; m + Math.min(h.step, e0 - s0) <= e0 && m < e0; m += h.step) {
      const st = zonedDate(day, m, tz);
      if (st < first) continue;
      const en = zonedDate(day, Math.min(m + h.step, e0), tz);
      slots.push({ start: st.toISOString(), end: en.toISOString(), minute: m });
    }
    if (slots.length) out.push({ day, slots });
  }
  return out;
}

// ---------- Origen del lead ----------
export const SOURCES = ["google", "facebook", "instagram", "web", "nextdoor", "whatsapp", "qr", "other"] as const;
export type LeadSourceCode = (typeof SOURCES)[number];
export const cleanSource = (v: string | null | undefined): LeadSourceCode => {
  const s = (v ?? "").toLowerCase().trim();
  if (s === "gbp" || s === "maps" || s === "google-business") return "google";
  if (s === "fb") return "facebook";
  if (s === "ig") return "instagram";
  if (s === "wa") return "whatsapp";
  if (s === "website" || s === "site" || s === "") return "web";
  return (SOURCES as readonly string[]).includes(s) ? (s as LeadSourceCode) : "other";
};

// ---------- Leads ----------
export type LeadStatus = "new" | "contacted" | "converted" | "discarded";
export type Lead = {
  id: string; company_id: string; form_id: string | null; form_name: string | null; status: LeadStatus; source: string;
  name: string; phone: string | null; email: string | null; zip: string | null;
  address: { street?: string; unit?: string; city?: string; state?: string; zip?: string; lat?: number; lng?: number } | null;
  service: string | null; preferred_start: string | null; preferred_end: string | null; note: string | null; sqft: number | null;
  photos: string[]; lang: string; customer_id: string | null; job_id: string | null; quote_id: string | null;
  contacted_at: string | null; converted_at: string | null; discarded_at: string | null; discard_reason: string | null;
  handled_by_name: string | null; created_at: string;
};
export const LEAD_SELECT = "id, company_id, form_id, form_name, status, source, name, phone, email, zip, address, service, preferred_start, preferred_end, note, sqft, photos, lang, customer_id, job_id, quote_id, contacted_at, converted_at, discarded_at, discard_reason, handled_by_name, created_at";
export const leadAddress = (l: Pick<Lead, "address" | "zip">) => {
  const a = l.address;
  const line = a ? [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && String(x).trim()).join(", ") : "";
  return line || (l.zip ? `ZIP ${l.zip}` : "");
};
export const LEAD_PHOTO_BUCKET = "lead-photos";

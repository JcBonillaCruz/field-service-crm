import type { Lead } from "@/lib/booking";
import type { QuoteSettings } from "@/lib/sales";

// =====================================================================
// Paso 11.6 · Pipeline de ventas (todos los módulos)
// Cada tarjeta es un lead (reserva en línea) o una cotización. La columna se calcula sola:
//   Lead nuevo      → lead "new"
//   Contactado      → lead "contacted" · cotización en borrador
//   Cotización env. → cotización enviada / vista, todavía sin respuesta
//   Seguimiento     → enviada hace N días sin respuesta, o ya salió un seguimiento, o la pasaron a mano
//   Ganado          → cotización aceptada / facturada · lead convertido en trabajo
//   Perdido         → cotización rechazada o vencida · lead descartado
// Un lead que ya tiene cotización se muestra como la cotización (con el origen del lead), sin repetir.
// =====================================================================
export const STAGES = ["new", "contacted", "sent", "followup", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];
export const OPEN_STAGES: Stage[] = ["new", "contacted", "sent", "followup"];

export const FOLLOWUP_CHOICES = [2, 3, 5, 7, 10, 14, 21] as const;
export const DEFAULT_FOLLOWUP_DAYS = [3, 7];
export function followupDays(s: QuoteSettings | null | undefined): number[] {
  const d = (s?.followup_days ?? DEFAULT_FOLLOWUP_DAYS).map(Number).filter((n) => Number.isFinite(n) && n > 0 && n <= 60);
  const clean = Array.from(new Set(d)).sort((a, b) => a - b).slice(0, 3);
  return clean.length ? clean : DEFAULT_FOLLOWUP_DAYS;
}

export type PipeQuote = {
  id: string; number: string; lead_id?: string | null; customer_id: string | null; customer_name: string; status: string; total: number;
  doc_date: string; expiry_date: string | null; sent_at: string | null; viewed_at: string | null; email_opened_at: string | null;
  accepted_at: string | null; declined_at: string | null; created_at: string; updated_at: string; emails: string[] | null;
  followups_sent: number | null; last_followup_at: string | null; pipeline_followup: boolean | null; lost_reason: string | null;
  project_name: string | null; subject: string | null;
};
export const PIPE_QUOTE_SELECT = "id, number, lead_id, customer_id, customer_name, status, total, doc_date, expiry_date, sent_at, viewed_at, email_opened_at, accepted_at, declined_at, created_at, updated_at, emails, followups_sent, last_followup_at, pipeline_followup, lost_reason, project_name, subject";

export type Card = {
  key: string; kind: "lead" | "quote"; id: string; stage: Stage;
  name: string; title: string; value: number; source: string | null;
  since: string;         // desde cuándo está en esta etapa (para "hace 3 días")
  closedAt: string | null; // ganado / perdido: cuándo
  tags: ("draft" | "viewed" | "expired" | "fu1" | "fu2" | "fu3" | "manual" | "noEmail")[];
  reason: string | null;
  lead?: Lead; quote?: PipeQuote;
};

const todayStr = () => new Date().toLocaleDateString("en-CA");
const daysSince = (iso: string | null, now: number) => (iso ? (now - new Date(iso).getTime()) / 86400000 : 0);

export function quoteStage(q: PipeQuote, firstDay: number, now = Date.now()): Stage {
  if (q.status === "accepted" || q.status === "invoiced") return "won";
  if (q.status === "declined") return "lost";
  if (q.status === "draft") return q.expiry_date && q.expiry_date < todayStr() ? "lost" : "contacted";
  if (q.expiry_date && q.expiry_date < todayStr()) return "lost";
  if (q.pipeline_followup || Number(q.followups_sent) > 0 || daysSince(q.sent_at ?? q.updated_at, now) >= firstDay) return "followup";
  return "sent";
}

export function buildCards(leads: Lead[], quotes: PipeQuote[], settings: QuoteSettings | null | undefined, now = Date.now()): Card[] {
  const first = followupDays(settings)[0];
  const leadByQuote = new Map<string, Lead>();
  leads.forEach((l) => { if (l.quote_id) leadByQuote.set(l.quote_id, l); });
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const quoteIds = new Set(quotes.map((q) => q.id));
  const quoted = new Set(quotes.map((q) => q.lead_id).filter(Boolean)); // Paso P.2: prospectos con una o más cotizaciones
  const cards: Card[] = [];
  for (const q of quotes) {
    const stage = quoteStage(q, first, now);
    const lead = (q.lead_id ? leadById.get(q.lead_id) : undefined) ?? leadByQuote.get(q.id);
    const expired = q.status !== "accepted" && q.status !== "invoiced" && q.status !== "declined" && Boolean(q.expiry_date && q.expiry_date < todayStr());
    const tags: Card["tags"] = [];
    if (q.status === "draft") tags.push("draft");
    if (q.viewed_at || q.email_opened_at || q.status === "viewed") if (stage === "sent" || stage === "followup") tags.push("viewed");
    if (expired) tags.push("expired");
    const fu = Number(q.followups_sent) || 0;
    if (fu > 0 && (stage === "followup" || stage === "sent")) tags.push(fu >= 3 ? "fu3" : fu === 2 ? "fu2" : "fu1");
    if (q.pipeline_followup && stage === "followup") tags.push("manual");
    if ((stage === "sent" || stage === "followup") && !(q.emails ?? []).length) tags.push("noEmail");
    const closedAt = stage === "won" ? q.accepted_at ?? q.updated_at : stage === "lost" ? q.declined_at ?? (expired ? q.expiry_date : null) ?? q.updated_at : null;
    cards.push({
      key: `q-${q.id}`, kind: "quote", id: q.id, stage, name: q.customer_name || lead?.name || "—",
      title: [q.number, q.project_name || q.subject || lead?.service].filter(Boolean).join(" · "),
      value: Number(q.total) || 0, source: lead?.source ?? null,
      since: stage === "followup" ? q.last_followup_at ?? q.sent_at ?? q.updated_at : stage === "sent" ? q.sent_at ?? q.updated_at : closedAt ?? q.created_at,
      closedAt, tags, reason: stage === "lost" ? q.lost_reason ?? (expired ? "expired" : null) : null, quote: q, lead,
    });
  }
  for (const l of leads) {
    if (quoted.has(l.id) || (l.quote_id && quoteIds.has(l.quote_id))) continue; // ya está como cotización
    let stage: Stage;
    if (l.status === "new") stage = "new";
    else if (l.status === "contacted") stage = "contacted";
    else if (l.status === "discarded") stage = "lost";
    else if (l.job_id) stage = "won";
    else if (l.quote_id) continue; // la cotización ya no está en la lista (borrada o fuera del periodo)
    else stage = "won";
    const closedAt = stage === "won" ? l.converted_at ?? l.created_at : stage === "lost" ? l.discarded_at ?? l.created_at : null;
    cards.push({
      key: `l-${l.id}`, kind: "lead", id: l.id, stage, name: l.name, title: l.service || l.form_name || "",
      value: 0, source: l.source, since: stage === "contacted" ? l.contacted_at ?? l.created_at : closedAt ?? l.created_at,
      closedAt, tags: [], reason: stage === "lost" ? l.discard_reason : null, lead: l,
    });
  }
  return cards;
}

// ¿Se puede soltar esta tarjeta en esa columna? Qué pasa al soltarla:
//   "do"    → se cambia aquí mismo (con o sin confirmación)
//   "open"  → abre la ventana del lead / la cotización para terminar ahí (convertir, enviar…)
//   null    → no se permite (regresa a su lugar)
export type DropAction = { kind: "do" | "open"; what: string } | null;
export function dropAction(c: Card, to: Stage): DropAction {
  if (c.stage === to) return null;
  if (c.kind === "lead") {
    if (c.stage === "won") return null;
    if (to === "new" && c.stage === "contacted") return { kind: "do", what: "leadNew" };
    if (to === "new" && c.stage === "lost") return { kind: "do", what: "leadReopen" };
    if (to === "contacted") return { kind: "do", what: "leadContacted" };
    if (to === "sent") return { kind: "open", what: "leadQuote" };
    if (to === "won") return { kind: "open", what: "leadJob" };
    if (to === "lost") return { kind: "open", what: "leadLost" };
    return null;
  }
  const q = c.quote!;
  if (q.status === "invoiced") return null;
  if (to === "new") return null;
  if (to === "contacted") return null;
  if (to === "sent") {
    if (q.status === "draft") return { kind: "open", what: "quoteSend" };
    if (c.stage === "followup") return q.pipeline_followup ? { kind: "do", what: "quoteUnfollow" } : null;
    if (c.stage === "lost" && q.status === "declined") return { kind: "do", what: "quoteReopen" };
    return null;
  }
  if (to === "followup") return q.status === "sent" || q.status === "viewed" ? (c.tags.includes("expired") ? null : { kind: "do", what: "quoteFollow" }) : null;
  if (to === "won") return q.status === "accepted" ? null : q.status === "draft" ? null : { kind: "do", what: "quoteWon" };
  if (to === "lost") return { kind: "do", what: "quoteLost" };
  return null;
}

export const LOST_REASONS = ["price", "competitor", "noAnswer", "notNeeded", "timing", "other"] as const;

import type { Lead } from "@/lib/booking";
import type { AddressSnap } from "@/lib/sales";
import type { CustomerOption } from "@/lib/sales-server";

// =====================================================================
// Paso P.2 · Prospectos: gente que pidió información o una cotización y todavía no contrata.
// Son los mismos "leads" de la base (reserva en línea o escritos a mano); nunca están en Clientes hasta convertirlos.
// =====================================================================
export const PROSPECT_STAGES = ["new", "contacted", "quote_sent", "quote_viewed", "follow_up", "accepted", "lost", "converted"] as const;
export type ProspectStage = (typeof PROSPECT_STAGES)[number];
export const OPEN_PROSPECT: ProspectStage[] = ["new", "contacted", "quote_sent", "quote_viewed", "follow_up", "accepted"];
export const STAGE_TONE: Record<ProspectStage, string> = {
  new: "bg-[#e9f7f4] text-[#0f766e]", contacted: "bg-[#eff6ff] text-[#1d4ed8]", quote_sent: "bg-[#eef2ff] text-[#4338ca]", quote_viewed: "bg-[#faf5ff] text-[#7e22ce]",
  follow_up: "bg-[#fff7ed] text-[#c2410c]", accepted: "bg-[#ecfdf5] text-[#047857]", lost: "bg-slate-100 text-slate-500", converted: "bg-[#dcfce7] text-[#166534]",
};
export const LOST_WHY = ["price", "competitor", "noAnswer", "notNeeded", "timing", "other"] as const;

export type Prospect = Pick<Lead, "id" | "company_id" | "source" | "name" | "phone" | "email" | "zip" | "address" | "service" | "note" | "lang" | "customer_id" | "job_id" | "photos" | "form_name" | "preferred_start" | "preferred_end" | "discard_reason" | "converted_at" | "discarded_at" | "created_at"> & {
  stage: ProspectStage; service_item_id: string | null; follow_up_at: string | null; follow_up_note: string | null; last_activity_at: string; created_by_name: string | null;
};
export const PROSPECT_SELECT = "id, company_id, source, name, phone, email, zip, address, service, note, lang, customer_id, job_id, photos, form_name, preferred_start, preferred_end, discard_reason, converted_at, discarded_at, created_at, stage, service_item_id, follow_up_at, follow_up_note, last_activity_at, created_by_name";
export type ProspectQuote = { id: string; lead_id: string; customer_id: string | null; number: string; status: string; total: number; doc_date: string; expiry_date: string | null; sent_at: string | null; created_at: string; subject: string | null };
export const PROSPECT_QUOTE_SELECT = "id, lead_id, customer_id, number, status, total, doc_date, expiry_date, sent_at, created_at, subject";
export const isPending = (q: Pick<ProspectQuote, "status">) => q.status === "sent" || q.status === "viewed";

// ---------- En la cotización, un prospecto se escoge igual que un cliente: su valor es "lead:<id>" ----------
const KEY = "lead:";
export const leadKey = (id: string) => `${KEY}${id}`;
export const leadIdOf = (v: string | null | undefined) => (v?.startsWith(KEY) ? v.slice(KEY.length) : null);
export type LeadOption = CustomerOption & { lead: Pick<Prospect, "phone" | "address" | "lang" | "service" | "service_item_id"> };
export const LEAD_OPTION_SELECT = "id, name, phone, email, address, lang, service, service_item_id";
type OptRow = Pick<Prospect, "id" | "name" | "email" | "phone" | "address" | "lang" | "service" | "service_item_id">;
export const leadOption = (l: OptRow): LeadOption => ({
  id: leadKey(l.id), display_name: l.name, nickname: null, email: l.email, company_name: null, payment_terms: null, currency: null,
  lead: { phone: l.phone, address: l.address, lang: l.lang, service: l.service, service_item_id: l.service_item_id },
});
export const leadSnap = (a: Prospect["address"]): AddressSnap => (a?.street ? { label: null, street: a.street, unit: a.unit ?? null, city: a.city ?? "", state: a.state ?? null, zip: a.zip ?? null, country: "US" } : null);
// Dirección del prospecto en el formulario (no existe en customer_addresses: se guarda solo dentro de la cotización)
export const LEAD_ADDR = "lead-address";
// Lo que se guarda en sales_docs
export const partyRow = (v: string, srcLead?: string | null): { customer_id: string | null; lead_id?: string | null } => (leadIdOf(v) ? { customer_id: null, lead_id: leadIdOf(v) } : { customer_id: v || null, ...(srcLead ? { lead_id: srcLead } : {}) });
export const partyOf = (d: { customer_id: string | null; lead_id?: string | null } | null | undefined) => d?.customer_id ?? (d?.lead_id ? leadKey(d.lead_id) : null);

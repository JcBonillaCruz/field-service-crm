"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useJobsTx } from "@/i18n/useJobsTx";
import { inputClass } from "@/components/customers/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import { LEAD_PHOTO_BUCKET, Lead, leadAddress } from "@/lib/booking";

// =====================================================================
// Paso 9.3 · Piezas compartidas de Leads: dibujo, origen, ventana del lead y cómo convertirlo
// =====================================================================

export function LeadArt({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="shrink-0 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#fff4ec" />
      <path d="M12 26.5 15.5 15a2.5 2.5 0 0 1 2.4-1.8h12.2a2.5 2.5 0 0 1 2.4 1.8L36 26.5V33a2.5 2.5 0 0 1-2.5 2.5h-19A2.5 2.5 0 0 1 12 33z" fill="#fff" stroke="#e8713a" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 26.5h7l1.6 3h6.8l1.6-3h7" fill="none" stroke="#e8713a" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="34.5" cy="13.5" r="5.5" fill="#e8713a" />
      <path d="M34.5 11v3M34.5 16.2v.1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M19.5 19.5h9M21 23h6" stroke="#f5b48f" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const SRC_COLOR: Record<string, string> = { google: "#2563eb", facebook: "#1d4ed8", instagram: "#c026d3", web: "#0f766e", nextdoor: "#16a34a", whatsapp: "#15803d", qr: "#4f46e5", other: "#64748b" };
export function SourceBadge({ source }: { source: string }) {
  const t = useTranslations("booking");
  const c = SRC_COLOR[source] ?? SRC_COLOR.other;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: `${c}14`, color: c }}>
    <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />{t.has(`src.${source}` as never) ? t(`src.${source}` as never) : source}</span>;
}

// "hace 12 min" / "hace 3 h" / "hace 2 días"
export function useAgo() {
  const t = useTranslations("leads");
  return (iso: string, now = Date.now()) => {
    const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
    return m < 1 ? t("justNow") : m < 60 ? t("minAgo", { n: m }) : m < 60 * 24 ? t("hAgo", { n: Math.floor(m / 60) }) : t("dAgo", { n: Math.floor(m / 1440) });
  };
}
export function useRequested() {
  const t = useTranslations("leads");
  const jt = useJobsTx();
  return (l: Pick<Lead, "preferred_start" | "preferred_end">) =>
    l.preferred_start ? `${jt.dayShort(new Date(l.preferred_start))} · ${l.preferred_end ? jt.range(new Date(l.preferred_start), new Date(l.preferred_end)) : jt.time(new Date(l.preferred_start))}` : t("asap");
}

// Recordar luego: se esconde de la ventana flotante por un rato (en este aparato)
const SNOOZE = "bp_lead_snooze";
export function snoozedUntil(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SNOOZE) || "{}") as Record<string, number>; } catch { return {}; }
}
export function snoozeLead(id: string, minutes = 30) {
  try {
    const now = Date.now();
    const m = Object.fromEntries(Object.entries(snoozedUntil()).filter(([, v]) => v > now));
    m[id] = now + minutes * 60000;
    localStorage.setItem(SNOOZE, JSON.stringify(m));
  } catch { /* sin almacenamiento: no pasa nada */ }
}

// Convertir: crea (o enlaza) el cliente con su dirección y abre el trabajo / la cotización ya llenos
export function useConvertLead() {
  const router = useRouter();
  const t = useTranslations("leads");
  const tb = useTranslations("booking");
  return async (l: Lead, kind: "job" | "quote"): Promise<string | null> => {
    const sb = createClient();
    const { data, error } = await sb.rpc("lead_customer", { p_lead: l.id });
    if (error || !data) return error?.message ?? t("eConvert");
    const r = data as { customer_id: string; address_id: string | null };
    const q = new URLSearchParams({ customer: r.customer_id, lead: l.id });
    if (r.address_id) q.set("site", r.address_id);
    if (kind === "job") {
      if (l.service) q.set("title", l.service);
      const src = tb.has(`src.${l.source}` as never) ? tb(`src.${l.source}` as never) : l.source;
      q.set("description", [t("descFrom", { src, form: l.form_name ?? "" }), l.sqft ? t("descSqft", { n: l.sqft.toLocaleString() }) : "", l.note ?? ""].filter(Boolean).join("\n"));
      if (l.preferred_start && l.preferred_end) { q.set("start", l.preferred_start); q.set("end", l.preferred_end); }
      router.push(`/dashboard/jobs/new?${q.toString()}`);
    } else router.push(`/dashboard/quotes/new?${q.toString()}`);
    return null;
  };
}
export const calendarHref = (l: Pick<Lead, "id" | "preferred_start">) =>
  l.preferred_start ? `/dashboard/jobs/schedule?view=week&date=${new Date(l.preferred_start).toLocaleDateString("en-CA")}&lead=${l.id}` : `/dashboard/jobs/schedule?lead=${l.id}`;

const ST: Record<string, string> = { new: "bg-[#fff4ec] text-[#c2410c] ring-[#fed7aa]", contacted: "bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]", converted: "bg-[#ecfdf5] text-[#047857] ring-[#a7f3d0]", discarded: "bg-slate-100 text-slate-500 ring-slate-200" };
export function StatusPill({ s }: { s: string }) {
  const t = useTranslations("leads");
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${ST[s] ?? ST.discarded}`}>{t(`st.${s}` as never)}</span>;
}

const REASONS = ["spam", "area", "notInterested", "duplicate", "noAnswer", "other"] as const;

// ---------- Ventana del lead (bandeja, calendario y aviso flotante usan la misma) ----------
export default function LeadPanel({ lead, onClose, onChanged, alert, more = 0, onNext }: {
  lead: Lead; onClose: () => void; onChanged?: (l: Lead) => void; alert?: boolean; more?: number; onNext?: () => void;
}) {
  const t = useTranslations("leads");
  const tc = useTranslations("common");
  const router = useRouter();
  const ago = useAgo();
  const requested = useRequested();
  const convert = useConvertLead();
  const [busy, setBusy] = useState<"" | "job" | "quote" | "contacted" | "discard">("");
  const [err, setErr] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [discard, setDiscard] = useState<{ reason: string; message: string; send: boolean } | null>(null);
  const sb = useMemo(() => createClient(), []);
  const addr = leadAddress(lead);
  const open = lead.status === "new" || lead.status === "contacted";

  useEffect(() => {
    setPhotos([]); setDiscard(null); setErr("");
    if (!lead.photos?.length) return;
    sb.storage.from(LEAD_PHOTO_BUCKET).createSignedUrls(lead.photos, 3600).then(({ data }) => setPhotos((data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[]));
  }, [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [onClose]);

  async function doConvert(kind: "job" | "quote") {
    setBusy(kind); setErr("");
    const e = await convert(lead, kind);
    if (e) { setBusy(""); setErr(e); } else onClose();
  }
  async function contacted() {
    setBusy("contacted");
    const patch = { status: "contacted" as const, contacted_at: new Date().toISOString() };
    const { error } = await sb.from("leads").update(patch).eq("id", lead.id);
    setBusy("");
    if (error) return setErr(error.message);
    onChanged?.({ ...lead, ...patch });
  }
  async function doDiscard() {
    if (!discard?.reason) return;
    setBusy("discard");
    const r = await fetch("/api/leads/discard", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lead: lead.id, reason: t(`why.${discard.reason}` as never), message: discard.send ? discard.message : "" }) }).then((x) => x.json()).catch(() => null);
    setBusy("");
    if (!r?.ok) return setErr(r?.error ?? t("eConvert"));
    onChanged?.({ ...lead, status: "discarded", discard_reason: t(`why.${discard.reason}` as never), discarded_at: new Date().toISOString() });
    onClose();
  }

  const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-2 text-[14px]"><span className="text-slate-500">{k}</span><span className="min-w-0 break-words text-[#0b1f3a]">{children}</span></div>
  );
  const pri = "flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-[14.5px] font-semibold transition-colors disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-[96] flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !alert) onClose(); }}>
      <div role="dialog" aria-modal className="flex max-h-[94vh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-[bp-pop-in_0.2s_ease-out] sm:rounded-3xl">
        <div className={`flex items-start gap-3 px-5 pb-3 pt-5 ${alert ? "bg-[#fff8f3]" : ""}`}>
          <LeadArt size={44} />
          <div className="min-w-0 flex-1">
            {alert && <p className="text-[12.5px] font-bold uppercase tracking-wide text-[#c2410c]">{t("newLeadAlert")}</p>}
            <h2 className="truncate text-[19px] font-semibold text-[#0b1f3a]">{lead.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-slate-500">
              <StatusPill s={lead.status} /><SourceBadge source={lead.source} /><span>{ago(lead.created_at)}</span>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={tc("close")} className="group/x flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-300 group-hover/x:rotate-90" fill="currentColor"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          {/* Lo que pidió, en grande: servicio y horario */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3">
            <p className="text-[15.5px] font-semibold text-[#0b1f3a]">{lead.service || lead.form_name || t("request")}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[14px] text-slate-600">
              <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="3" y="4.5" width="14" height="12" rx="2" /><path d="M3 8.5h14M7 2.5v3M13 2.5v3" /></svg>{requested(lead)}
            </p>
          </div>
          <div className="mt-2 divide-y divide-slate-100">
            {lead.phone && <Row k={t("phone")}><a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-[#0f766e] hover:underline">{lead.phone}</a></Row>}
            {lead.email && <Row k={t("email")}><a href={`mailto:${lead.email}`} className="text-[#0f766e] hover:underline">{lead.email}</a></Row>}
            {addr && <Row k={t("address")}><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`} target="_blank" rel="noreferrer" className="hover:underline">{addr}</a></Row>}
            {lead.sqft ? <Row k={t("sqft")}>{lead.sqft.toLocaleString()} ft²</Row> : null}
            {lead.note && <Row k={t("note")}><span className="whitespace-pre-line">{lead.note}</span></Row>}
            {lead.form_name && <Row k={t("form")}>{lead.form_name}</Row>}
            {lead.status === "discarded" && lead.discard_reason && <Row k={t("why0")}>{lead.discard_reason}</Row>}
            {lead.handled_by_name && lead.status !== "new" && <Row k={t("by")}>{lead.handled_by_name}</Row>}
          </div>
          {photos.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">{photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-20 w-20 rounded-xl object-cover ring-1 ring-slate-200 transition-transform hover:scale-105" /></a>)}</div>
          )}
          {lead.status === "converted" && (
            <div className="mt-3 flex flex-wrap gap-2">
              {lead.job_id && <button type="button" onClick={() => router.push(`/dashboard/jobs/${lead.job_id}`)} className="rounded-lg bg-[#ecfdf5] px-3 py-2 text-[13.5px] font-semibold text-[#047857] hover:bg-[#d1fae5]">{t("openJob")}</button>}
              {lead.quote_id && <button type="button" onClick={() => router.push(`/dashboard/quotes/${lead.quote_id}`)} className="rounded-lg bg-[#ecfdf5] px-3 py-2 text-[13.5px] font-semibold text-[#047857] hover:bg-[#d1fae5]">{t("openQuote")}</button>}
            </div>
          )}

          {discard && (
            <div className="mt-4 rounded-2xl border border-slate-200 p-4 animate-[bp-pop-in_0.2s_ease-out]">
              <p className="mb-1.5 text-[13px] font-medium text-slate-600">{t("whyQ")}</p>
              <SelectMenu value={discard.reason} placeholder={t("pickReason")} options={REASONS.map((r) => ({ value: r, label: t(`why.${r}` as never) }))} onChange={(v) => setDiscard({ ...discard, reason: v })} />
              {lead.email && (
                <label className="mt-3 flex items-center gap-2 text-[13.5px] text-slate-700">
                  <input type="checkbox" checked={discard.send} onChange={(e) => setDiscard({ ...discard, send: e.target.checked })} className="h-4 w-4 rounded border-slate-300 accent-[#0f766e]" />{t("sendMsg")}
                </label>
              )}
              {discard.send && <textarea value={discard.message} onChange={(e) => setDiscard({ ...discard, message: e.target.value })} rows={3} maxLength={1000} className={`${inputClass} mt-2 resize-y`} />}
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={doDiscard} disabled={!discard.reason || busy === "discard"} className="rounded-lg bg-slate-700 px-4 py-2 text-[14px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50">{t("discard")}</button>
                <button type="button" onClick={() => setDiscard(null)} className="rounded-lg px-3 py-2 text-[14px] text-slate-500 hover:bg-slate-50">{tc("cancel")}</button>
              </div>
            </div>
          )}
          {err && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-[13.5px] text-red-700">{err}</p>}
        </div>

        {open && !discard && (
          <div className="border-t border-slate-100 bg-white px-5 pb-5 pt-4">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => doConvert("job")} disabled={Boolean(busy)} className={`${pri} bg-[#0f766e] text-white hover:bg-[#0c5f59]`}>{busy === "job" ? tc("loading") : t("toJob")}</button>
              <button type="button" onClick={() => doConvert("quote")} disabled={Boolean(busy)} className={`${pri} border border-[#0f766e] text-[#0f766e] hover:bg-[#f3fbf8]`}>{busy === "quote" ? tc("loading") : t("toQuote")}</button>
              {lead.phone && <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} onClick={() => { if (lead.status === "new") contacted(); }} className={`${pri} bg-[#eff6ff] text-[#1d4ed8] hover:bg-[#dbeafe]`}>
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><path d="M3.6 2.5h3l1.4 3.6-1.9 1.3a10 10 0 0 0 4.5 4.5l1.3-1.9 3.6 1.4v3c0 .9-.7 1.6-1.6 1.6C8 16 4 12 3.9 4.1c0-.9.7-1.6 1.6-1.6z" /></svg>{t("call")}</a>}
              {lead.preferred_start && <button type="button" onClick={() => { router.push(calendarHref(lead)); onClose(); }} className={`${pri} bg-slate-100 text-slate-700 hover:bg-slate-200`}>{t("seeCal")}</button>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] font-semibold">
              {lead.status === "new" && <button type="button" onClick={contacted} disabled={Boolean(busy)} className="text-[#1d4ed8] hover:underline">{t("markContacted")}</button>}
              <button type="button" onClick={() => setDiscard({ reason: "", message: lead.lang === "es" ? t("discardMsgEs") : t("discardMsgEn"), send: false })} className="text-slate-500 hover:text-slate-700 hover:underline">{t("discard")}</button>
              {alert && <button type="button" onClick={() => { snoozeLead(lead.id); onClose(); }} className="ml-auto text-slate-500 hover:text-slate-700 hover:underline">{t("later")}</button>}
              {alert && more > 0 && onNext && <button type="button" onClick={onNext} className="text-[#c2410c] hover:underline">{t("nextLead", { n: more })}</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

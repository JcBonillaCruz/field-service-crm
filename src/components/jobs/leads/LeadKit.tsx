"use client";

import { useScrollLock } from "@/lib/use-scroll-lock";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useSubscriptionsOn } from "@/components/module-ctx";
import { leadKey } from "@/lib/prospects";
import ConvertDialog from "@/components/prospects/ConvertDialog";
import { useJobsTx } from "@/i18n/useJobsTx";
import { inputClass } from "@/components/customers/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import { LEAD_PHOTO_BUCKET, Lead, leadAddress } from "@/lib/booking";

// =====================================================================
// Paso 9.3 · Piezas compartidas de Leads: dibujo, origen, ventana del lead y cómo convertirlo
// =====================================================================

export function LeadArt({ size = 40 }: { size?: number }) {
  // Tarjeta de contacto nueva con un destello: "llegó alguien nuevo"
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="shrink-0 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105">
      <defs>
        <linearGradient id="la-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f0fbf8" /><stop offset="1" stopColor="#d6f1ea" /></linearGradient>
        <linearGradient id="la-av" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2dd4bf" /><stop offset="1" stopColor="#0f766e" /></linearGradient>
        <linearGradient id="la-st" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#60a5fa" /><stop offset="1" stopColor="#2563eb" /></linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="43" height="43" rx="13" fill="url(#la-bg)" stroke="#c5ebe1" />
      <rect x="9" y="13" width="26" height="22" rx="4.5" fill="#fff" stroke="#b9e3d8" strokeWidth="1.2" />
      <circle cx="16.5" cy="21.5" r="3.6" fill="url(#la-av)" />
      <path d="M11.8 30.5c.8-2.6 2.6-4 4.7-4s3.9 1.4 4.7 4" fill="url(#la-av)" />
      <rect x="23.5" y="19.5" width="8" height="2.2" rx="1.1" fill="#99d9cb" />
      <rect x="23.5" y="24" width="6" height="2.2" rx="1.1" fill="#cdeee6" />
      <circle cx="35.5" cy="13" r="6.3" fill="url(#la-st)" stroke="#fff" strokeWidth="1.6" />
      <path d="M35.5 9.9l.85 2.25 2.25.85-2.25.85-.85 2.25-.85-2.25-2.25-.85 2.25-.85z" fill="#fff" />
    </svg>
  );
}

// Íconos de acción (dos tonos, mismo estilo que los de la app)
export function ActionIcon({ kind }: { kind: "call" | "text" | "calendar" }) {
  const g = kind === "call" ? ["#34d399", "#059669"] : kind === "text" ? ["#60a5fa", "#2563eb"] : ["#a5b4fc", "#6366f1"];
  const id = `ai-${kind}`;
  return (
    <svg viewBox="0 0 28 28" className="h-7 w-7 shrink-0 transition-transform duration-200 group-hover:scale-110" aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={g[0]} /><stop offset="1" stopColor={g[1]} /></linearGradient></defs>
      <rect width="28" height="28" rx="8.5" fill={`url(#${id})`} />
      {kind === "call" && <path d="M10.2 7.5h2.3l1.2 3.1-1.5 1.1a8.6 8.6 0 0 0 4.1 4.1l1.1-1.5 3.1 1.2v2.3c0 .8-.6 1.4-1.4 1.4-6.1-.2-10.2-4.3-10.3-10.3 0-.8.6-1.4 1.4-1.4z" fill="#fff" />}
      {kind === "text" && (<>
        <path d="M7.5 9.2c0-1 .8-1.7 1.7-1.7h9.6c1 0 1.7.8 1.7 1.7v6.6c0 1-.8 1.7-1.7 1.7h-5.6l-3.6 3v-3h-.4c-1 0-1.7-.8-1.7-1.7z" fill="#fff" />
        <circle cx="11" cy="12.5" r="1.1" fill={g[1]} /><circle cx="14" cy="12.5" r="1.1" fill={g[1]} /><circle cx="17" cy="12.5" r="1.1" fill={g[1]} />
      </>)}
      {kind === "calendar" && (<>
        <rect x="7.5" y="8.5" width="13" height="12" rx="2.2" fill="#fff" />
        <path d="M7.5 12.2h13" stroke={g[1]} strokeWidth="1.4" />
        <path d="M11 7v3M17 7v3" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="10.4" y="14.4" width="2.6" height="2.4" rx=".6" fill={g[1]} /><rect x="14.6" y="14.4" width="2.6" height="2.4" rx=".6" fill="#c7d2fe" />
      </>)}
    </svg>
  );
}

// Origen del lead: el ícono de cada plataforma + su nombre (sin "pastilla" de fondo)
export function SourceLogo({ source, size = 16 }: { source: string; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true, className: "shrink-0" } as const;
  switch (source) {
    case "google": return (
      <svg {...p}><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
        <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
        <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z" />
        <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" /></svg>);
    case "facebook": return (
      <svg {...p}><circle cx="12" cy="12" r="11" fill="#1877F2" /><path fill="#fff" d="M13.3 20.9v-6.6h2.2l.4-2.6h-2.6V10c0-.7.4-1.4 1.5-1.4h1.2V6.4s-1-.2-2-.2c-2.1 0-3.4 1.2-3.4 3.5v2H8.3v2.6h2.3v6.6z" /></svg>);
    case "instagram": return (
      <svg {...p}><defs><linearGradient id="ig-g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#FEDA75" /><stop offset=".35" stopColor="#FA7E1E" /><stop offset=".6" stopColor="#D62976" /><stop offset="1" stopColor="#4F5BD5" /></linearGradient></defs>
        <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="url(#ig-g)" /><rect x="6" y="6" width="12" height="12" rx="3.6" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="12" cy="12" r="2.9" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="16.4" cy="7.6" r="1" fill="#fff" /></svg>);
    case "whatsapp": return (
      <svg {...p}><path fill="#25D366" d="M12 1.5A10.4 10.4 0 0 0 3 17.2L1.6 22.4l5.3-1.4A10.4 10.4 0 1 0 12 1.5z" />
        <path fill="#fff" d="M9.1 7.2c-.2-.5-.4-.5-.6-.5h-.5a1 1 0 0 0-.7.3c-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.8 2.2.9 2.6.7 3.1.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.5-.3-1.6-.8c-.2-.1-.4-.1-.5.1l-.8.9c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.4.2-.4.6-1.3l.1-.4-.8-2.2z" /></svg>);
    case "nextdoor": return (
      <svg {...p}><circle cx="12" cy="12" r="11" fill="#8ED500" /><path fill="#fff" d="M12 6.2 6.3 11h1.6v6.6h3v-4h2.2v4h3V11h1.6z" /></svg>);
    case "qr": return (
      <svg {...p}><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#eef2ff" /><path fill="#4f46e5" d="M5.5 5.5h5v5h-5zm1.5 1.5v2h2V7zm6.5-1.5h5v5h-5zm1.5 1.5v2h2V7zM5.5 13.5h5v5h-5zm1.5 1.5v2h2v-2zm6.5-1.5h2v2h-2zm3 0h2v2h-2zm-3 3h2v2h-2zm3 0h2v2h-2z" /></svg>);
    case "web": return (
      <svg {...p}><circle cx="12" cy="12" r="10.5" fill="#e9f7f4" /><circle cx="12" cy="12" r="7" fill="none" stroke="#0f766e" strokeWidth="1.6" /><path d="M5 12h14M12 5c2 1.9 2.8 4.3 2.8 7s-.8 5.1-2.8 7c-2-1.9-2.8-4.3-2.8-7S10 6.9 12 5z" fill="none" stroke="#0f766e" strokeWidth="1.4" /></svg>);
    default: return (
      <svg {...p}><circle cx="12" cy="12" r="10.5" fill="#f1f5f9" /><path d="M10.3 13.7a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-.7.7M13.7 10.3a3 3 0 0 0-4.2 0l-2.3 2.3a3 3 0 0 0 4.2 4.2l.7-.7" fill="none" stroke="#64748b" strokeWidth="1.7" strokeLinecap="round" /></svg>);
  }
}
export function SourceBadge({ source }: { source: string }) {
  const t = useTranslations("booking");
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-slate-600">
    <SourceLogo source={source} />{t.has(`src.${source}` as never) ? t(`src.${source}` as never) : source}</span>;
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
  const t = useTranslations("leads");
  const tb = useTranslations("booking");
  // Devuelve a dónde ir (o el error). Quien la usa cierra su ventana primero y luego navega.
  return async (l: Lead, kind: "job" | "quote"): Promise<{ href?: string; error?: string }> => {
    // Paso P.2: cotizar NO crea un cliente; la cotización queda a nombre del prospecto
    if (kind === "quote") return { href: `/dashboard/quotes/new?customer=${l.customer_id ?? leadKey(l.id)}&lead=${l.id}` };
    const sb = createClient();
    const { data, error } = await sb.rpc("lead_customer", { p_lead: l.id });
    if (error || !data) return { error: t("eConvert") };
    const r = data as { customer_id: string; address_id: string | null };
    const q = new URLSearchParams({ customer: r.customer_id, lead: l.id });
    if (r.address_id) q.set("site", r.address_id);
    if (kind === "job") {
      if (l.service) q.set("title", l.service);
      const src = tb.has(`src.${l.source}` as never) ? tb(`src.${l.source}` as never) : l.source;
      q.set("description", [t("descFrom", { src, form: l.form_name ?? "" }), l.sqft ? t("descSqft", { n: l.sqft.toLocaleString() }) : "", l.note ?? ""].filter(Boolean).join("\n"));
      if (l.preferred_start && l.preferred_end) { q.set("start", l.preferred_start); q.set("end", l.preferred_end); }
    }
    return { href: `/dashboard/jobs/new?${q.toString()}` };
  };
}
export const calendarHref = (l: Pick<Lead, "id" | "preferred_start">) =>
  l.preferred_start ? `/dashboard/jobs/schedule?view=week&date=${new Date(l.preferred_start).toLocaleDateString("en-CA")}&lead=${l.id}` : `/dashboard/jobs/schedule?lead=${l.id}`;

const ST: Record<string, string> = { new: "bg-[#e9f7f4] text-[#0f766e] ring-[#bfe7de]", contacted: "bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]", converted: "bg-[#ecfdf5] text-[#047857] ring-[#a7f3d0]", discarded: "bg-slate-100 text-slate-500 ring-slate-200" };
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
  const agency = useSubscriptionsOn(); // Paso F.1: en una agencia no hay agenda de trabajos: cotización o cliente
  const [busy, setBusy] = useState<"" | "job" | "quote" | "contacted" | "discard">("");
  const [err, setErr] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [discard, setDiscard] = useState<{ reason: string; message: string; send: boolean } | null>(null);
  const sb = useMemo(() => createClient(), []);
  useScrollLock(true);
  const addr = leadAddress(lead);
  const open = lead.status === "new" || lead.status === "contacted";

  useEffect(() => {
    setPhotos([]); setDiscard(null); setErr("");
    if (!lead.photos?.length) return;
    sb.storage.from(LEAD_PHOTO_BUCKET).createSignedUrls(lead.photos, 3600).then(({ data }) => setPhotos((data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[]));
  }, [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [onClose]);

  // Paso P.2: un trabajo es de un cliente: primero se convierte (y se avisa si ya existe uno con el mismo teléfono o correo)
  const tp = useTranslations("prospects");
  const [ask, setAsk] = useState(false);
  async function doConvert(kind: "job" | "quote", ready = false) {
    if (kind === "job" && !lead.customer_id && !ready) return setAsk(true);
    setBusy(kind); setErr("");
    const r = await convert(lead, kind);
    if (r.error || !r.href) { setBusy(""); setErr(r.error ?? t("eConvert")); return; }
    // Trabajo: se abre en la ventana emergente de "Nuevo trabajo" (como en la Agenda) si está lista; si no, la página
    const w = window as unknown as { __bpNewJob?: (q: URLSearchParams) => Promise<boolean> };
    if (kind === "job" && w.__bpNewJob) {
      const ok = await w.__bpNewJob(new URL(r.href, window.location.origin).searchParams);
      if (ok) { setBusy(""); onClose(); return; }
    }
    go(r.href);
  }
  // Primero se cierra la ventana y después se navega (si no, la ventana regresa la dirección y no pasa nada)
  const go = (href: string) => { onClose(); setTimeout(() => router.push(href), 0); };
  const digits = (lead.phone ?? "").replace(/\D/g, "");
  const first = lead.name.split(" ")[0];
  const smsBody = lead.lang === "es"
    ? `Hola ${first}, le escribimos por su solicitud de ${lead.service || "servicio"}. ¿Le confirmamos la cita?`
    : `Hi ${first}, we're reaching out about your ${lead.service || "service"} request. Can we confirm your appointment?`;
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
  const act = "group flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-2 text-[13.5px] font-semibold text-[#0b1f3a] shadow-[0_1px_2px_rgba(15,40,60,0.04)] transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md";
  const pri = "flex h-10 items-center justify-center gap-2 rounded-xl px-3 text-[14px] font-semibold transition-colors disabled:opacity-60";

  return (
    // Paso 10.5o: ventana flotante en el centro también en el celular (ya no sube desde abajo); lo de atrás no se mueve
    <div className="fixed inset-0 z-[96] flex items-center justify-center overscroll-contain bg-[#0b1f3a]/70 p-4 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !alert) onClose(); }}>
      <div role="dialog" aria-modal className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[480px] flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_30px_80px_rgba(0,0,0,0.35)] animate-[bpPop_.16s_ease-out]">
        <div className={`flex items-start gap-3 px-5 pb-3 pt-5 `}>
          <LeadArt size={40} />
          <div className="min-w-0 flex-1">
            {alert && <p className="text-[12px] font-bold uppercase tracking-wide text-[#0f766e]">{t("newLeadAlert")}</p>}
            <h2 className="truncate text-[17px] font-semibold text-[#0b1f3a]">{lead.name}</h2>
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
              {lead.job_id && <button type="button" onClick={() => go(`/dashboard/jobs/${lead.job_id}`)} className="rounded-lg bg-[#ecfdf5] px-3 py-2 text-[13.5px] font-semibold text-[#047857] hover:bg-[#d1fae5]">{t("openJob")}</button>}
              {lead.quote_id && <button type="button" onClick={() => go(`/dashboard/quotes/${lead.quote_id}`)} className="rounded-lg bg-[#ecfdf5] px-3 py-2 text-[13.5px] font-semibold text-[#047857] hover:bg-[#d1fae5]">{t("openQuote")}</button>}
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
              {agency ? <button type="button" onClick={() => setAsk(true)} disabled={Boolean(busy) || Boolean(lead.customer_id)} className={`${pri} bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}>{t("toClient")}</button>
              : <button type="button" onClick={() => doConvert("job")} disabled={Boolean(busy)} className={`${pri} bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}>{busy === "job" ? tc("loading") : t("toJob")}</button>}
              <button type="button" onClick={() => doConvert("quote")} disabled={Boolean(busy)} className={`${pri} border border-[#0f766e] text-[#0f766e] hover:bg-[#f3fbf8]`}>{busy === "quote" ? tc("loading") : t("toQuote")}</button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {digits ? <a href={`tel:${digits.length === 10 ? `+1${digits}` : `+${digits}`}`} onClick={() => { if (lead.status === "new") contacted(); }} className={act}>
                <ActionIcon kind="call" />{t("call")}</a> : <span />}
              {digits ? <a href={`sms:${digits.length === 10 ? `+1${digits}` : `+${digits}`}?&body=${encodeURIComponent(smsBody)}`} onClick={() => { if (lead.status === "new") contacted(); }} className={act}>
                <ActionIcon kind="text" />{t("text")}</a> : <span />}
              {lead.preferred_start && !agency ? <button type="button" onClick={() => go(calendarHref(lead))} className={act}>
                <ActionIcon kind="calendar" />{t("calShort")}</button> : <span />}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] font-semibold">
              {lead.status === "new" && <button type="button" onClick={contacted} disabled={Boolean(busy)} className="text-[#1d4ed8] hover:underline">{t("markContacted")}</button>}
              <button type="button" onClick={() => setDiscard({ reason: "", message: lead.lang === "es" ? t("discardMsgEs") : t("discardMsgEn"), send: false })} className="text-slate-500 hover:text-slate-700 hover:underline">{t("discard")}</button>
              <button type="button" onClick={() => go(`/dashboard/prospects/${lead.id}`)} className="text-[#0f766e] hover:underline">{tp("openProspect")}</button>
              {alert && <button type="button" onClick={() => { snoozeLead(lead.id); onClose(); }} className="ml-auto text-slate-500 hover:text-slate-700 hover:underline">{t("later")}</button>}
              {alert && more > 0 && onNext && <button type="button" onClick={onNext} className="text-[#0f766e] hover:underline">{t("nextLead", { n: more })}</button>}
            </div>
          </div>
        )}
      </div>
      {ask && <ConvertDialog leadId={lead.id} name={lead.name} onClose={() => setAsk(false)} onDone={(id) => { setAsk(false); if (agency) go(`/dashboard/customers/${id}`); else doConvert("job", true); }} />}
    </div>
  );
}

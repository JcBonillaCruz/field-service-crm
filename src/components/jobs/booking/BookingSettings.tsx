"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/client";
import { inputClass } from "@/components/customers/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import ColorPicker from "@/components/ui/ColorPicker";
import { confirmDelete } from "@/lib/confirm";
import { useJobsTx } from "@/i18n/useJobsTx";
import {
  BookField, BookHours, BookService, BookingForm, FORM_SELECT, canContact, completeFields, defaultHours, normHours, slugify, templatesFor, Template,
} from "@/lib/booking";
import type { JobSettings } from "@/lib/jobs";
import { SourceLogo } from "@/components/jobs/leads/LeadKit";

// =====================================================================
// Paso 9.1 · Reservas en línea (dentro de Configuración de Trabajos)
// Lista de formularios · editor (campos del catálogo, servicios, horarios, marca) · compartir (links por origen, QR, código)
// =====================================================================
const card = "rounded-2xl border border-slate-200 bg-white";
const btn = "rounded-lg bg-[#0b1f3a] px-4 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-50";
const ghost = "rounded-lg px-3 py-2 text-[13.5px] font-semibold text-[#0f766e] transition-colors hover:bg-[#f3fbf8]";

function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}
// Opción única: círculos que se llenan (estilo de la app)
function Circles<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)} className="flex items-center gap-2 text-[14px] text-[#0b1f3a]">
          <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors ${value === o.v ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300"}`}>
            {value === o.v && <svg viewBox="0 0 20 20" className="h-3 w-3 text-white" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3.2 3L15 6.5" /></svg>}
          </span>{o.label}
        </button>
      ))}
    </div>
  );
}
const FormArt = ({ kind }: { kind: string }) => {
  const c = kind === "emergency" ? ["#fee2e2", "#dc2626"] : kind === "cleaning" ? ["#e0f2fe", "#0284c7"] : kind === "general" ? ["#ede9fe", "#7c3aed"] : ["#dcfce7", "#16a34a"];
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: c[0] }}>
      <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none">
        <rect x="5" y="3.5" width="14" height="17" rx="2.5" fill="#fff" stroke={c[1]} strokeWidth="1.6" />
        <path d="M8.5 8h7M8.5 11.5h7M8.5 15h4" stroke={c[1]} strokeWidth="1.6" strokeLinecap="round" />
        {kind === "emergency" ? <path d="M17.5 13.5l-2 3.2h2.4l-1.6 3" stroke={c[1]} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          : <circle cx="17.5" cy="17.5" r="3" fill={c[1]} />}
      </svg>
    </span>
  );
};

type Draft = Omit<BookingForm, "id" | "company_id" | "submissions" | "position" | "created_at"> & { id?: string };

export default function BookingSettings({ companyId, module, settings, patch, canEdit }: {
  companyId: string; module: string; settings: JobSettings; patch: (p: Partial<JobSettings>) => Promise<void>; canEdit: boolean;
}) {
  const T = useTranslations("booking");
  const tc = useTranslations("common");
  const jt = useJobsTx();
  const sb = useMemo(() => createClient(), []);
  const [forms, setForms] = useState<BookingForm[] | null>(null);
  const [slug, setSlug] = useState<string>("");
  const [slugEdit, setSlugEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [picking, setPicking] = useState(false);
  const [share, setShare] = useState<BookingForm | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState("services"); // sección abierta del editor (una a la vez)
  const [svcOpen, setSvcOpen] = useState<number | null>(null);
  const [labelOpen, setLabelOpen] = useState<string | null>(null);
  const [brand, setBrand] = useState<{ logo: string | null; color: string }>({ logo: null, color: "#0f766e" });
  const [uploading, setUploading] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);
  const say = (text: string, error = false) => { setMsg({ text, error }); setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 2600); };
  const origin = typeof window !== "undefined" ? window.location.origin : "https://app.brightproapp.com";

  useEffect(() => {
    let live = true;
    (async () => {
      const [{ data, error }, s] = await Promise.all([
        sb.from("booking_forms").select(FORM_SELECT).eq("company_id", companyId).order("position").order("created_at"),
        sb.rpc("booking_company_slug", { p_company: companyId }),
      ]);
      const { data: p } = await sb.from("sales_prefs").select("logo_url, pdf_settings").eq("company_id", companyId).maybeSingle();
      const acc = (p?.pdf_settings as { accent?: string } | null)?.accent;
      if (live) setBrand({ logo: (p?.logo_url as string | null) ?? null, color: acc && /^#[0-9a-f]{6}$/i.test(acc) ? acc : "#0f766e" });
      if (!live) return;
      if (error) { setForms([]); say(T("needsSql"), true); return; }
      setForms(((data ?? []) as BookingForm[]).map((f) => ({ ...f, fields: completeFields(f.fields), hours: normHours(f.hours) })));
      if (typeof s.data === "string") setSlug(s.data);
    })();
    return () => { live = false; };
  }, [companyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<Draft>) => { setDraft((d) => (d ? { ...d, ...p } : d)); setDirty(true); };
  const setField = (i: number, p: Partial<BookField>) => draft && set({ fields: draft.fields.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const setHours = (p: Partial<BookHours>) => draft && set({ hours: { ...draft.hours, ...p } });

  function startFrom(t: Template) {
    const base = slugify(t.name);
    let s = base, n = 1;
    while ((forms ?? []).some((f) => f.slug === s)) s = `${base}-${++n}`;
    setDraft({
      slug: s, name: t.name, kind: t.kind, is_active: true, fields: t.fields.map((f) => (f.key === "datetime" ? { ...f, show: t.askTime && f.show } : f)), services: t.services,
      hours: defaultHours(settings), title_en: t.title_en, title_es: t.title_es, intro_en: t.intro_en, intro_es: t.intro_es,
      thanks_en: null, thanks_es: null, color: null, logo_url: null, default_lang: "en",
    });
    setDirty(true); setPicking(false); setOpen("services"); setSvcOpen(null);
  }
  async function save() {
    if (!draft) return;
    if (!draft.name.trim()) return say(T("eName"), true);
    const svc = draft.fields.find((f) => f.key === "service");
    if (svc?.show && !draft.services.filter((s) => s.en.trim() || s.es.trim()).length) return say(T("eServices"), true);
    if (draft.fields.find((f) => f.key === "datetime")?.show && !draft.hours.days.length) return say(T("eDays"), true);
    if (!canContact(draft.fields)) { setOpen("fields"); return say(T("needContact"), true); }
    if (draft.color && !/^#[0-9a-f]{6}$/i.test(draft.color)) { setOpen("look"); return say(T("eColor"), true); }
    const s = slugify(draft.slug || draft.name);
    if ((forms ?? []).some((f) => f.slug === s && f.id !== draft.id)) return say(T("eSlug"), true);
    setSaving(true);
    const row = {
      company_id: companyId, slug: s, name: draft.name.trim(), kind: draft.kind, is_active: draft.is_active, fields: draft.fields,
      services: draft.services.map((x) => ({ en: x.en.trim() || x.es.trim(), es: x.es.trim() || x.en.trim(), desc_en: x.desc_en?.trim() || undefined, desc_es: x.desc_es?.trim() || undefined, price: x.price && x.price > 0 ? x.price : null })).filter((x) => x.en),
      hours: draft.hours, title_en: draft.title_en?.trim() || null, title_es: draft.title_es?.trim() || null, intro_en: draft.intro_en?.trim() || null,
      intro_es: draft.intro_es?.trim() || null, thanks_en: draft.thanks_en?.trim() || null, thanks_es: draft.thanks_es?.trim() || null,
      color: draft.color, logo_url: draft.logo_url, default_lang: draft.default_lang,
    };
    const { data, error } = draft.id
      ? await sb.from("booking_forms").update(row).eq("id", draft.id).select(FORM_SELECT).single()
      : await sb.from("booking_forms").insert({ ...row, position: forms?.length ?? 0 }).select(FORM_SELECT).single();
    setSaving(false);
    if (error || !data) return say(error?.message ?? T("eSave"), true);
    const f = { ...(data as BookingForm), fields: completeFields((data as BookingForm).fields), hours: normHours((data as BookingForm).hours) };
    setForms((l) => (draft.id ? (l ?? []).map((x) => (x.id === f.id ? f : x)) : [...(l ?? []), f]));
    const isNew = !draft.id;
    setDraft(null); setDirty(false); say(T("saved"));
    if (isNew) setShare(f);
  }
  async function toggleActive(f: BookingForm) {
    setForms((l) => (l ?? []).map((x) => (x.id === f.id ? { ...x, is_active: !f.is_active } : x)));
    const { error } = await sb.from("booking_forms").update({ is_active: !f.is_active }).eq("id", f.id);
    if (error) say(error.message, true); else say(f.is_active ? T("paused") : T("live"));
  }
  async function del(f: BookingForm) {
    if (!(await confirmDelete({ title: T("delQ", { name: f.name }), message: T("delMsg") }))) return;
    const { error } = await sb.from("booking_forms").delete().eq("id", f.id);
    if (error) return say(error.message, true);
    setForms((l) => (l ?? []).filter((x) => x.id !== f.id));
  }
  // Logo del formulario (si la empresa todavía no tiene logo, también queda como logo de la empresa)
  async function uploadLogo(f: File) {
    if (!/^image\//.test(f.type) || f.size > 3 * 1024 * 1024) return say(T("eLogo"), true);
    setUploading(true);
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : f.type === "image/svg+xml" ? "svg" : "jpg";
    const path = `${companyId}/booking-logo-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("org-logos").upload(path, f, { upsert: true, contentType: f.type });
    setUploading(false);
    if (error) return say(error.message, true);
    const url = sb.storage.from("org-logos").getPublicUrl(path).data.publicUrl;
    set({ logo_url: url });
    if (!brand.logo) {
      await sb.from("sales_prefs").upsert({ company_id: companyId, logo_url: url, updated_at: new Date().toISOString() }, { onConflict: "company_id" });
      setBrand((b) => ({ ...b, logo: url }));
    }
  }
  async function saveSlug() {
    if (slugEdit === null) return;
    const { data, error } = await sb.rpc("booking_set_slug", { p_company: companyId, p_slug: slugEdit });
    if (error) return say(/taken/.test(error.message) ? T("slugTaken") : /short/.test(error.message) ? T("slugShort") : error.message, true);
    setSlug(String(data)); setSlugEdit(null); say(T("saved"));
  }

  // ---------- Arrastrar para ordenar ----------
  const dragFrom = useRef<number | null>(null);
  const move = (from: number, to: number) => {
    if (!draft || from === to || to < 0 || to >= draft.fields.length) return;
    const l = [...draft.fields]; const [x] = l.splice(from, 1); l.splice(to, 0, x); set({ fields: l });
  };

  if (forms === null) return <div className={`${card} p-6 text-[14px] text-slate-500`}>{tc("loading")}</div>;

  // ============ Editor (secciones que se abren de una en una) ============
  if (draft) {
    const askTime = draft.fields.find((f) => f.key === "datetime")?.show;
    const svcOn = draft.fields.find((f) => f.key === "service")?.show;
    const HOURS = Array.from({ length: 25 }, (_, h) => ({ value: `${String(h % 24).padStart(2, "0")}:00`, label: h === 24 ? T("midnight") : jt.hour(h * 60) }));
    const shownCount = draft.fields.filter((f) => f.show).length;
    const color = draft.color || brand.color;
    const logo = draft.logo_url || brand.logo;
    const lbl = "mb-1 block text-[12.5px] font-medium text-slate-600";
    const small = `${inputClass} !py-2 !text-[14px]`;
    return (
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={async () => { if (dirty && !(await confirmDelete({ title: T("discardQ"), message: T("discardMsg"), confirmLabel: T("discard") }))) return; setDraft(null); setDirty(false); }}
            className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-600 hover:text-[#0b1f3a]">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5 7 10l5 5" /></svg>{T("allForms")}
          </button>
          <div className="flex items-center gap-2">
            {draft.id && <button type="button" onClick={() => setOpen("share")} className={ghost}>{T("links")}</button>}
            {draft.id && <a href={`${origin}/book/${slug}/${draft.slug}?src=web`} target="_blank" rel="noreferrer" className={ghost}>{T("preview")}</a>}
            {dirty && <button type="button" onClick={save} disabled={saving} className={`${btn} animate-[bp-pop-in_0.2s_ease-out]`}>{saving ? tc("saving") : T("saveForm")}</button>}
          </div>
        </div>

        <Sec open={open} setOpen={setOpen} k="share" title={T("links")} sub={draft.id ? `${origin.replace(/^https?:\/\//, "")}/book/${slug}/${draft.slug}` : T("saveFirst")}>
          {draft.id ? <ShareBody form={draft} companySlug={slug} origin={origin} /> : <p className="text-[13px] text-slate-500">{T("saveFirst")}</p>}
        </Sec>

        <Sec open={open} setOpen={setOpen} k="general" title={T("secGeneral")} sub={`${draft.name || "—"} · ${draft.is_active ? T("liveTag") : T("pausedTag")}`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className={lbl}>{T("formName")}</span>
              <input value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} className={small} /></label>
            <label className="block"><span className={lbl}>{T("formLink")}</span>
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 pl-3 text-[13px] text-slate-400 focus-within:border-[#0f766e] focus-within:bg-white">
                <span className="truncate">/book/{slug}/</span>
                <input value={draft.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} maxLength={40} className="min-w-0 flex-1 bg-transparent py-2 pr-3 text-[14px] text-slate-800 focus:outline-none" />
              </div></label>
          </div>
          <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3">
            <span><span className="block text-[14px] font-medium text-[#0b1f3a]">{T("active")}</span><span className="block text-[12.5px] text-slate-500">{T("activeText")}</span></span>
            <Toggle on={draft.is_active} onChange={(v) => set({ is_active: v })} label={T("active")} />
          </div>
        </Sec>

        <Sec open={open} setOpen={setOpen} k="services" title={T("services")} sub={svcOn ? T("nServices", { n: draft.services.length }) : T("servicesOff")}>
          <div className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3">
            <span><span className="block text-[14px] font-medium text-[#0b1f3a]">{T("askService")}</span><span className="block text-[12.5px] text-slate-500">{T("servicesText")}</span></span>
            <Toggle on={Boolean(svcOn)} onChange={(v) => set({ fields: draft.fields.map((f) => (f.key === "service" ? { ...f, show: v, required: v } : f)) })} label={T("askService")} />
          </div>
          {svcOn && (
            <div className="space-y-2">
              {draft.services.map((s, i) => {
                const up = (p: Partial<BookService>) => set({ services: draft.services.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                const isOpen = svcOpen === i;
                return (
                  <div key={i} className="rounded-xl border border-slate-200">
                    <div className="flex items-center gap-2 px-3 py-2">
                      <button type="button" onClick={() => setSvcOpen(isOpen ? null : i)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{s.en || s.es || T("newService")}</span>
                        <span className="block truncate text-[12px] text-slate-500">{[s.es, s.price ? `$${s.price}` : ""].filter(Boolean).join(" · ") || T("tapToEdit")}</span>
                      </button>
                      <button type="button" onClick={() => setSvcOpen(isOpen ? null : i)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-[#0f766e] hover:bg-[#f3fbf8]">{isOpen ? T("doneEdit") : tc("edit")}</button>
                      <button type="button" onClick={() => { set({ services: draft.services.filter((_, j) => j !== i) }); setSvcOpen(null); }} aria-label={tc("delete")} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-all hover:rotate-90 hover:bg-red-50 hover:text-red-600">
                        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                      </button>
                    </div>
                    {isOpen && (
                      <div className="grid gap-2.5 border-t border-slate-100 px-3 pb-3 pt-3 sm:grid-cols-2">
                        <label className="block"><span className={lbl}>{T("svcNameEn")}</span><input value={s.en} onChange={(e) => up({ en: e.target.value })} maxLength={60} className={small} /></label>
                        <label className="block"><span className={lbl}>{T("svcNameEs")}</span><input value={s.es} onChange={(e) => up({ es: e.target.value })} maxLength={60} className={small} /></label>
                        <label className="block"><span className={lbl}>{T("svcDescEn")}</span><textarea value={s.desc_en ?? ""} onChange={(e) => up({ desc_en: e.target.value })} rows={2} maxLength={160} className={`${small} resize-none`} /></label>
                        <label className="block"><span className={lbl}>{T("svcDescEs")}</span><textarea value={s.desc_es ?? ""} onChange={(e) => up({ desc_es: e.target.value })} rows={2} maxLength={160} className={`${small} resize-none`} /></label>
                        <label className="block"><span className={lbl}>{T("svcPrice")}</span>
                          <div className="relative w-40"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">$</span>
                            <input inputMode="decimal" value={s.price ?? ""} onChange={(e) => { const n = e.target.value.replace(/[^\d.]/g, ""); up({ price: n ? Number(n) : null }); }} placeholder={T("noPrice")} className={`${small} pl-7`} /></div>
                          <span className="mt-1 block text-[11.5px] text-slate-400">{T("svcPriceHint")}</span></label>
                      </div>
                    )}
                  </div>
                );
              })}
              <button type="button" onClick={() => { set({ services: [...draft.services, { en: "", es: "" }] }); setSvcOpen(draft.services.length); }} className="rounded-lg border border-dashed border-slate-300 px-4 py-2 text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e] hover:bg-[#f3fbf8]">{T("addService")}</button>
            </div>
          )}
        </Sec>

        <Sec open={open} setOpen={setOpen} k="fields" title={T("fields")} sub={T("nFields", { n: shownCount })}>
          <p className="mb-3 text-[12.5px] text-slate-500">{T("fieldsText")}</p>
          {!canContact(draft.fields) && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{T("needContact")}</p>}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="hidden grid-cols-[1.25rem_minmax(0,1fr)_5.5rem_6rem_3.5rem] items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11.5px] font-semibold uppercase tracking-wide text-slate-400 sm:grid">
              <span /><span>{T("colField")}</span><span className="text-center">{T("show")}</span><span className="text-center">{T("required")}</span><span />
            </div>
            {draft.fields.map((f, i) => f.key === "service" ? null : (
              <div key={f.key} draggable onDragStart={() => { dragFrom.current = i; }} onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (dragFrom.current !== null) move(dragFrom.current, i); dragFrom.current = null; }}
                className="border-b border-slate-100 last:border-b-0">
                <div className={`grid grid-cols-[1.25rem_minmax(0,1fr)_auto_auto_auto] items-center gap-2 px-3 py-2 sm:grid-cols-[1.25rem_minmax(0,1fr)_5.5rem_6rem_3.5rem] ${f.show ? "" : "bg-slate-50/70"}`}>
                  <span className="cursor-grab text-slate-300 active:cursor-grabbing" aria-hidden>
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><circle cx="7.5" cy="5" r="1.3" /><circle cx="12.5" cy="5" r="1.3" /><circle cx="7.5" cy="10" r="1.3" /><circle cx="12.5" cy="10" r="1.3" /><circle cx="7.5" cy="15" r="1.3" /><circle cx="12.5" cy="15" r="1.3" /></svg>
                  </span>
                  <span className="min-w-0"><span className={`block truncate text-[14px] font-medium ${f.show ? "text-[#0b1f3a]" : "text-slate-400"}`}>{T(`f.${f.key}` as never)}</span>
                    {f.show && <span className="block truncate text-[11.5px] text-slate-400">{f.label_en} · {f.label_es}</span>}</span>
                  <span className="flex justify-center"><Toggle on={f.show} onChange={(v) => setField(i, { show: v, required: v ? f.required : false })} label={T("show")} /></span>
                  <label className={`flex items-center justify-center gap-1.5 text-[12.5px] ${f.show ? "text-slate-600" : "text-slate-300"}`}>
                    <input type="checkbox" checked={f.required} disabled={!f.show} onChange={(e) => setField(i, { required: e.target.checked })} className="h-4 w-4 rounded border-slate-300 accent-[#0f766e]" /><span className="sm:hidden">{T("required")}</span>
                  </label>
                  <span className="flex justify-end">
                    <button type="button" onClick={() => setLabelOpen(labelOpen === f.key ? null : f.key)} disabled={!f.show} aria-label={T("editLabels")} title={T("editLabels")} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-[#f3fbf8] hover:text-[#0f766e] disabled:opacity-30">
                      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M13.5 3.5l3 3L7 16H4v-3z" /></svg>
                    </button>
                  </span>
                </div>
                {labelOpen === f.key && f.show && (
                  <div className="grid gap-2 bg-slate-50/60 px-3 pb-3 pt-1 sm:grid-cols-2 sm:pl-9">
                    <label className="block"><span className={lbl}>{T("labelEn")}</span><input value={f.label_en} onChange={(e) => setField(i, { label_en: e.target.value })} maxLength={60} className={small} /></label>
                    <label className="block"><span className={lbl}>{T("labelEs")}</span><input value={f.label_es} onChange={(e) => setField(i, { label_es: e.target.value })} maxLength={60} className={small} /></label>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Sec>

        <Sec open={open} setOpen={setOpen} k="hours" title={T("hours")} sub={askTime ? `${jt.dayNames("short").filter((_, i) => draft.hours.days.includes(i)).join(", ")} · ${jt.hour(Number(draft.hours.start.slice(0, 2)) * 60)}–${jt.hour(Number(draft.hours.end.slice(0, 2)) * 60)}` : T("hoursOff")}>
          <div className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3">
            <span><span className="block text-[14px] font-medium text-[#0b1f3a]">{T("askTime")}</span><span className="block text-[12.5px] text-slate-500">{T("hoursText")}</span></span>
            <Toggle on={Boolean(askTime)} onChange={(v) => set({ fields: draft.fields.map((f) => (f.key === "datetime" ? { ...f, show: v, required: v } : f)) })} label={T("askTime")} />
          </div>
          {askTime && (<>
            <p className={lbl}>{T("days")}</p>
            <div className="flex flex-wrap gap-1.5">
              {jt.dayNames("short").map((d, i) => {
                const on = draft.hours.days.includes(i);
                return <button key={d} type="button" onClick={() => setHours({ days: on ? draft.hours.days.filter((x) => x !== i) : [...draft.hours.days, i].sort() })}
                  className={`h-9 min-w-[3rem] rounded-lg border px-2.5 text-[13px] font-semibold transition-all ${on ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}>{d}</button>;
              })}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="block"><span className={lbl}>{T("from")}</span><SelectMenu value={draft.hours.start} options={HOURS.slice(0, 24)} onChange={(v) => setHours({ start: v })} /></label>
              <label className="block"><span className={lbl}>{T("to")}</span><SelectMenu value={draft.hours.end} options={HOURS.slice(1).map((h) => (h.label === T("midnight") ? { value: "23:59", label: T("midnight") } : h))} onChange={(v) => setHours({ end: v })} /></label>
              <label className="block"><span className={lbl}>{T("window")}</span><SelectMenu value={String(draft.hours.step)} options={[30, 60, 120, 180, 240].map((m) => ({ value: String(m), label: T("windowN", { n: m >= 60 ? `${m / 60}h` : `${m} min` }) }))} onChange={(v) => setHours({ step: Number(v) })} /></label>
              <label className="block"><span className={lbl}>{T("notice")}</span><SelectMenu value={String(draft.hours.min_notice_h)} options={[0, 1, 2, 4, 12, 24, 48].map((h) => ({ value: String(h), label: h === 0 ? T("noNotice") : T("noticeN", { n: h }) }))} onChange={(v) => setHours({ min_notice_h: Number(v) })} /></label>
              <label className="block"><span className={lbl}>{T("ahead")}</span><SelectMenu value={String(draft.hours.max_days)} options={[14, 30, 60, 90].map((d) => ({ value: String(d), label: T("aheadN", { n: d }) }))} onChange={(v) => setHours({ max_days: Number(v) })} /></label>
              <label className="block"><span className={lbl}>{T("blocked")}</span>
                <input type="date" min={new Date().toISOString().slice(0, 10)} onChange={(e) => { const v = e.target.value; if (v && !draft.hours.blocked.includes(v)) setHours({ blocked: [...draft.hours.blocked, v].sort() }); e.target.value = ""; }} className={small} /></label>
            </div>
            {draft.hours.blocked.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {draft.hours.blocked.map((d) => (
                  <span key={d} className="flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-[12.5px] font-medium text-slate-700">
                    {jt.dayShort(new Date(`${d}T12:00:00`))}
                    <button type="button" onClick={() => setHours({ blocked: draft.hours.blocked.filter((x) => x !== d) })} aria-label={tc("delete")} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-white"><svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg></button>
                  </span>
                ))}
              </div>
            )}
          </>)}
        </Sec>

        <Sec open={open} setOpen={setOpen} k="look" title={T("look")} sub={T("lookSub")}>
          <div className="grid gap-5 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <div>
              <p className={lbl}>{T("logo")}</p>
              <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2">
                {logo ? <img src={logo} alt="Logo" className="max-h-full max-w-full object-contain" /> : <span className="px-3 text-center text-[12.5px] text-slate-400">{T("noLogo")}</span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                <button type="button" onClick={() => logoInput.current?.click()} disabled={uploading} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{uploading ? tc("saving") : logo ? T("changeLogo") : T("uploadLogo")}</button>
                {draft.logo_url && <button type="button" onClick={() => set({ logo_url: null })} className="text-[13px] font-semibold text-slate-500 hover:underline">{T("useCompanyLogo")}</button>}
              </div>
              <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = ""; }} />
              {!brand.logo && !draft.logo_url && <p className="mt-1 text-[11.5px] text-amber-700">{T("logoMissing")}</p>}
            </div>
            <div>
              <p className={lbl}>{T("color")}</p>
              <Circles value={draft.color ? "own" : "brand"} onChange={(v) => set({ color: v === "brand" ? null : draft.color ?? brand.color })} options={[{ v: "brand", label: T("brandColor") }, { v: "own", label: T("ownColor") }]} />
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className="h-9 w-9 rounded-lg ring-1 ring-slate-200" style={{ background: color }} />
                {draft.color ? (
                  <>
                    <input value={draft.color} onChange={(e) => { const v = e.target.value.trim(); set({ color: v.startsWith("#") ? v.slice(0, 7) : `#${v.slice(0, 6)}` }); }} className={`${small} !w-28 font-mono`} />
                    <div className="w-64"><ColorPicker label={T("color")} value={/^#[0-9a-f]{6}$/i.test(draft.color) ? draft.color : brand.color} onChange={(c) => set({ color: c })} /></div>
                  </>
                ) : <span className="text-[12.5px] text-slate-500">{T("brandColorHint")}</span>}
              </div>
              <p className="mb-2 mt-4 text-[12.5px] font-medium text-slate-600">{T("lang")}</p>
              <Circles value={draft.default_lang} onChange={(v) => set({ default_lang: v })} options={[{ v: "en", label: "English" }, { v: "es", label: "Español" }]} />
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="block"><span className={lbl}>{T("titleEn")}</span><input value={draft.title_en ?? ""} onChange={(e) => set({ title_en: e.target.value })} maxLength={70} className={small} /></label>
            <label className="block"><span className={lbl}>{T("titleEs")}</span><input value={draft.title_es ?? ""} onChange={(e) => set({ title_es: e.target.value })} maxLength={70} className={small} /></label>
            <label className="block"><span className={lbl}>{T("introEn")}</span><textarea value={draft.intro_en ?? ""} onChange={(e) => set({ intro_en: e.target.value })} rows={2} maxLength={240} className={`${small} resize-y`} /></label>
            <label className="block"><span className={lbl}>{T("introEs")}</span><textarea value={draft.intro_es ?? ""} onChange={(e) => set({ intro_es: e.target.value })} rows={2} maxLength={240} className={`${small} resize-y`} /></label>
            <label className="block"><span className={lbl}>{T("thanksEn")}</span><textarea value={draft.thanks_en ?? ""} onChange={(e) => set({ thanks_en: e.target.value })} rows={2} maxLength={240} placeholder={T("thanksPh")} className={`${small} resize-y`} /></label>
            <label className="block"><span className={lbl}>{T("thanksEs")}</span><textarea value={draft.thanks_es ?? ""} onChange={(e) => set({ thanks_es: e.target.value })} rows={2} maxLength={240} placeholder={T("thanksPhEs")} className={`${small} resize-y`} /></label>
          </div>
        </Sec>

        {dirty && <div className="flex justify-end pt-1"><button type="button" onClick={save} disabled={saving} className={btn}>{saving ? tc("saving") : T("saveForm")}</button></div>}
        {msg && <Toast {...msg} />}
      </div>
    );
  }

  // ============ Lista ============
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <section className={`${card} p-5`}>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e9f7f4]">
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none"><circle cx="12" cy="12" r="8.5" fill="#fff" stroke="#0f766e" strokeWidth="1.6" /><path d="M3.8 12h16.4M12 3.5c2.4 2.4 3.4 5.3 3.4 8.5s-1 6.1-3.4 8.5c-2.4-2.4-3.4-5.3-3.4-8.5s1-6.1 3.4-8.5z" stroke="#0f766e" strokeWidth="1.4" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-semibold text-[#0b1f3a]">{T("intro")}</h3>
            <p className="text-[13px] text-slate-500">{T("introText")}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {slugEdit === null ? (
                <>
                  <code className="min-w-0 max-w-full truncate rounded-lg bg-slate-50 px-3 py-1.5 text-[13px] text-slate-700">{origin.replace(/^https?:\/\//, "")}/book/<b>{slug}</b></code>
                  {canEdit && <button type="button" onClick={() => setSlugEdit(slug)} className={ghost}>{tc("edit")}</button>}
                </>
              ) : (
                <>
                  <input autoFocus value={slugEdit} onChange={(e) => setSlugEdit(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") saveSlug(); }} maxLength={40} className={`${inputClass} !w-56 !py-2`} />
                  <button type="button" onClick={saveSlug} className={btn}>{tc("save")}</button>
                  <button type="button" onClick={() => setSlugEdit(null)} className="rounded-lg px-3 py-2 text-[14px] text-slate-500 hover:bg-slate-50">{tc("cancel")}</button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className={`${card} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-[16px] font-semibold text-[#0b1f3a]">{T("forms")}</h3><p className="text-[13px] text-slate-500">{T("formsText")}</p></div>
          {canEdit && <button type="button" onClick={() => setPicking((v) => !v)} className={btn}>{T("newForm")}</button>}
        </div>
        {picking && (
          <div className="mt-4 grid gap-2 rounded-xl border border-[#bfe7de] bg-[#f6fbfa] p-3 sm:grid-cols-2">
            <p className="text-[13px] font-medium text-slate-600 sm:col-span-2">{T("pickTpl")}</p>
            {templatesFor(module).map((t) => (
              <button key={t.kind} type="button" onClick={() => startFrom(t)} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-all hover:-translate-y-0.5 hover:border-[#0f766e] hover:shadow-sm">
                <FormArt kind={t.kind} />
                <span className="min-w-0"><span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{T(`tpl.${t.text ?? t.kind}` as never)}</span>
                  <span className="block text-[12.5px] text-slate-500">{T(`tplText.${t.text ?? t.kind}` as never)}</span></span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 space-y-2">
          {forms.length === 0 && !picking && <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-[14px] text-slate-500">{T("empty")}</p>}
          {forms.map((f) => (
            <div key={f.id} className={`flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 transition-shadow hover:shadow-sm sm:flex-row sm:items-center sm:gap-3 ${f.is_active ? "" : "opacity-70"}`}>
              {/* Arriba: ícono + nombre del formulario (título) y debajo, en letra chica, el estado */}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <FormArt kind={f.kind} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{f.name}</span>
                  <span className="block truncate text-[12px] text-slate-500">{f.is_active ? T("liveTag") : T("pausedTag")} · {T("received", { n: f.submissions })}</span>
                </span>
              </div>
              {/* Abajo (en móvil): Compartir, Editar, encendido y borrar */}
              <div className="flex shrink-0 items-center justify-end gap-1 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0">
                <button type="button" onClick={() => setShare(f)} className={ghost}>{T("share")}</button>
                {canEdit && <button type="button" onClick={() => { setDraft({ ...f }); setDirty(false); setOpen("share"); setSvcOpen(null); setLabelOpen(null); }} className={ghost}>{tc("edit")}</button>}
                {canEdit && <Toggle on={f.is_active} onChange={() => toggleActive(f)} label={T("active")} />}
                {canEdit && <button type="button" onClick={() => del(f)} aria-label={tc("delete")} className="ml-1 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h12M8 6V4.5h4V6M6 6l.7 10h6.6L14 6" /></svg>
                </button>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={`${card} p-5`}>
        <h3 className="text-[16px] font-semibold text-[#0b1f3a]">{T("alerts")}</h3>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <span className="max-w-md text-[13px] text-slate-500">{T("alertsText")}</span>
          <div className="w-56"><SelectMenu value={String(settings.lead_realert_hours ?? 2)} ariaLabel={T("alerts")}
            options={[0, 1, 2, 4, 8, 24].map((h) => ({ value: String(h), label: h === 0 ? T("noRealert") : T("realertN", { n: h }) }))}
            onChange={(v) => patch({ lead_realert_hours: Number(v) })} /></div>
        </div>
      </section>

      {share && <ShareDialog form={share} companySlug={slug} origin={origin} onClose={() => setShare(null)} />}
      {msg && <Toast {...msg} />}
    </div>
  );
}

// Sección del editor que se abre y se cierra (fuera del componente para que los campos no pierdan el cursor al escribir)
function Sec({ k, title, sub, children, open, setOpen }: { k: string; title: string; sub: string; children: React.ReactNode; open: string; setOpen: (k: string) => void }) {
  const on = open === k;
  return (
    <section className={`${card} overflow-hidden transition-shadow ${on ? "shadow-[0_8px_28px_rgba(15,40,60,0.08)] ring-1 ring-[#bfe7de]" : "bg-slate-50/60"}`}>
      <button type="button" onClick={() => setOpen(on ? "" : k)} aria-expanded={on} className="flex w-full items-center gap-3 px-5 py-3.5 text-left">
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-[#0b1f3a]">{title}</span><span className="block truncate text-[12.5px] text-slate-500">{sub}</span></span>
        <svg viewBox="0 0 20 20" className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${on ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m5 8 5 5 5-5" /></svg>
      </button>
      {on && <div className="border-t border-slate-100 bg-white px-5 pb-5 pt-4 animate-[bp-pop-in_0.18s_ease-out]">{children}</div>}
    </section>
  );
}

function Toast({ text, error }: { text: string; error?: boolean }) {
  return <div role="status" className={`fixed bottom-5 left-1/2 z-[95] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg animate-[bp-pop-in_0.2s_ease-out] ${error ? "bg-[#be123c]" : "bg-[#0b1f3a]"}`}>{text}</div>;
}

// ---------- Compartir: un link por cada origen, QR y código para la página web ----------
const SHARE_SOURCES = ["google", "facebook", "web", "instagram", "whatsapp", "qr"] as const;
function ShareDialog({ form, companySlug, origin, onClose }: { form: BookingForm; companySlug: string; origin: string; onClose: () => void }) {
  const T = useTranslations("booking");
  const tc = useTranslations("common");
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", on, true); return () => window.removeEventListener("keydown", on, true); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-[640px] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl animate-[bp-pop-in_0.2s_ease-out] sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div><h3 className="text-[18px] font-semibold text-[#0b1f3a]">{T("shareTitle", { name: form.name })}</h3><p className="text-[13px] text-slate-500">{T("shareText")}</p></div>
          <button type="button" onClick={onClose} aria-label={tc("close")} className="group/x flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-300 group-hover/x:rotate-90" fill="currentColor"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
          </button>
        </div>
        <div className="mt-4"><ShareBody form={form} companySlug={companySlug} origin={origin} /></div>
      </div>
    </div>
  );
}

// Links por origen, QR y código para la página (en la ventana de Compartir y dentro del editor)
function ShareBody({ form, companySlug, origin }: { form: Pick<BookingForm, "slug" | "name" | "is_active">; companySlug: string; origin: string }) {
  const T = useTranslations("booking");
  const base = `${origin}/book/${companySlug}/${form.slug}`;
  const [copied, setCopied] = useState("");
  const [qr, setQr] = useState("");
  const embed = `<iframe src="${base}?src=web&embed=1" style="width:100%;max-width:560px;height:760px;border:0;border-radius:16px" title="${form.name.replace(/"/g, "")}" loading="lazy"></iframe>`;
  useEffect(() => { QRCode.toDataURL(`${base}?src=qr`, { margin: 1, width: 520, color: { dark: "#0b1f3a", light: "#ffffff" } }).then(setQr).catch(() => setQr("")); }, [base]);
  const copy = (k: string, text: string) => { navigator.clipboard?.writeText(text).then(() => { setCopied(k); setTimeout(() => setCopied((c) => (c === k ? "" : c)), 1800); }).catch(() => null); };
  return (
    <div>
        {!form.is_active && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{T("pausedWarn")}</p>}
        <div className="space-y-2">
          {SHARE_SOURCES.filter((s) => s !== "qr").map((s) => {
            const url = `${base}?src=${s}`;
            return (
              <div key={s} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <span className="flex w-36 shrink-0 items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]"><SourceLogo source={s} size={18} />{T(`src.${s}` as never)}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-slate-500">{url.replace(/^https?:\/\//, "")}</span>
                <button type="button" onClick={() => copy(s, url)} className={`${ghost} !py-1.5`}>{copied === s ? T("copied") : T("copy")}</button>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[12px] text-slate-400">{T("srcHint")}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr]">
          <div className="flex flex-col items-center gap-2">
            {qr ? <img src={qr} alt="QR" className="h-36 w-36 rounded-xl border border-slate-200 p-1.5" /> : <div className="h-36 w-36 rounded-xl bg-slate-50" />}
            {qr && <a href={qr} download={`${form.slug}-qr.png`} className={`${ghost} !py-1.5`}>{T("downloadQr")}</a>}
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-slate-600">{T("embed")}</p>
            <textarea readOnly value={embed} rows={4} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} resize-none font-mono !text-[12px]`} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => copy("embed", embed)} className={`${ghost} !py-1.5`}>{copied === "embed" ? T("copied") : T("copyCode")}</button>
              <a href={`${base}?src=web`} target="_blank" rel="noreferrer" className={`${ghost} !py-1.5`}>{T("preview")}</a>
            </div>
          </div>
        </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Combobox, ComboboxInput, ComboboxOption, ComboboxOptions } from "@headlessui/react";
import type { BookField, BookingForm, FieldKey, Slot } from "@/lib/booking";
import { compressPhoto } from "@/lib/photo-compress";

// =====================================================================
// Paso 9.2 · Formulario público (lo ve el cliente). Mobile first: pocos pasos, botones grandes.
// Pasos: 1) servicio  2) día y hora  3) datos de contacto. Los que la empresa apagó no aparecen.
// =====================================================================
type Lang = "en" | "es";
const TX = {
  en: {
    next: "Continue", back: "Back", send: "Send request", sending: "Sending…", step: "Step {a} of {b}", optional: "optional",
    pickService: "What do you need?", pickDay: "Pick a day", pickTime: "What time would you like us to arrive?", changeDay: "Change day", pickDayErr: "Pick a day", pickTimeErr: "Pick a time", months: "Previous month|Next month", noDays: "No times available online right now — send your request and we'll call you to schedule.",
    details: "Your details", required: "Please fill this in", phoneBad: "Enter a valid phone number", emailBad: "Enter a valid email", zipBad: "Enter a 5-digit ZIP code",
    addPhotos: "Add photos", photosHint: "Up to 3 photos", streetPh: "Start typing your address", unit: "Apt / Unit",
    thanks: "Request sent!", thanksText: "Thanks! We received your request and will contact you shortly to confirm.", sentTo: "We sent a copy to {email}.",
    another: "Send another request", call: "Call us", notConfirmed: "This is a request — your visit is confirmed once we contact you.",
    tooMany: "Too many requests in a short time. Please call us instead.", fail: "Something went wrong. Please try again.", powered: "Online booking by",
    sqftPh: "e.g. 1,800", asap: "As soon as possible", privacy: "We'll only use your info to contact you about this request.",
  },
  es: {
    next: "Continuar", back: "Atrás", send: "Enviar solicitud", sending: "Enviando…", step: "Paso {a} de {b}", optional: "opcional",
    pickService: "¿Qué necesita?", pickDay: "Elija un día", pickTime: "¿A qué hora prefiere que lleguemos?", changeDay: "Cambiar día", pickDayErr: "Elija un día", pickTimeErr: "Elija un horario", months: "Mes anterior|Mes siguiente", noDays: "Por ahora no hay horarios en línea: envíe su solicitud y le llamamos para agendar.",
    details: "Sus datos", required: "Llene este dato", phoneBad: "Escriba un teléfono válido", emailBad: "Escriba un correo válido", zipBad: "Escriba un código postal de 5 dígitos",
    addPhotos: "Agregar fotos", photosHint: "Hasta 3 fotos", streetPh: "Empiece a escribir su dirección", unit: "Apto / Unidad",
    thanks: "¡Solicitud enviada!", thanksText: "¡Gracias! Recibimos su solicitud y le contactaremos pronto para confirmar.", sentTo: "Le enviamos una copia a {email}.",
    another: "Enviar otra solicitud", call: "Llámenos", notConfirmed: "Esto es una solicitud: su cita queda confirmada cuando le contactemos.",
    tooMany: "Demasiadas solicitudes en poco tiempo. Por favor llámenos.", fail: "Algo salió mal. Intente de nuevo.", powered: "Reservas en línea por",
    sqftPh: "ej. 1,800", asap: "Lo antes posible", privacy: "Solo usaremos sus datos para contactarle sobre esta solicitud.",
  },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const sess = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
const tint = (hex: string, a: number) => { const h = hex.replace("#", ""); return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`; };
const fmtPhone = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 10); return d.length < 4 ? d : d.length < 7 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; };

type Addr = { street: string; unit: string; city: string; state: string; zip: string; lat?: number | null; lng?: number | null };
type Sug = { id: string; main: string; secondary: string };

export default function BookingPublic({ companySlug, form, company, logoUrl, phone, accent, whiteLabel, initialLang, source, embed, days, timezone, today }: {
  companySlug: string; form: BookingForm; company: string; logoUrl: string | null; phone: string | null; accent: string; whiteLabel: boolean;
  initialLang: Lang; source: string; embed: boolean; days: { day: string; slots: Slot[] }[]; timezone: string; today: string;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = TX[lang];
  const shown = form.fields.filter((f) => f.show);
  const has = (k: FieldKey) => shown.some((f) => f.key === k);
  const fld = (k: FieldKey) => shown.find((f) => f.key === k);
  const label = (f?: BookField) => (f ? (lang === "es" ? f.label_es || f.label_en : f.label_en || f.label_es) : "");
  const t0 = useRef(Date.now());

  // Pasos: primero lo que necesita, luego día y hora, al final sus datos (en el orden que eligió la empresa)
  const steps = useMemo(() => {
    const out: ("service" | "datetime" | "details")[] = [];
    if (form.fields.some((f) => f.show && f.key === "service") && form.services.length) out.push("service");
    if (form.fields.some((f) => f.show && f.key === "datetime")) out.push("datetime");
    out.push("details");
    return out;
  }, [form.fields, form.services.length]);
  const [step, setStep] = useState(0);
  const cur = steps[step];

  const [service, setService] = useState("");
  const [day, setDay] = useState("");
  const [timeOpen, setTimeOpen] = useState(false); // después de elegir el día se abre la pantalla de horarios
  const [slot, setSlot] = useState<Slot | null>(null);
  const [v, setV] = useState({ name: "", phone: "", email: "", zip: "", note: "", sqft: "" });
  const [addr, setAddr] = useState<Addr>({ street: "", unit: "", city: "", state: "", zip: "" });
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState("");
  const hp = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [step, done]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const svcName = (s: { en: string; es: string }) => (lang === "es" ? s.es || s.en : s.en || s.es);
  const dayLong = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const tm = (iso: string) => new Date(iso).toLocaleTimeString(lang === "es" ? "es-US" : "en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });

  function check(s: typeof cur): boolean {
    const e: Record<string, string> = {};
    if (s === "service" && fld("service")?.required && !service) e.service = t.required;
    if (s === "datetime" && fld("datetime")?.required && days.length && !slot) { e.datetime = day ? t.pickTimeErr : t.pickDayErr; if (day) setTimeOpen(true); }
    if (s === "details") {
      if (v.name.trim().length < 2) e.name = t.required;
      if (v.phone.replace(/\D/g, "").length < 10) e.phone = t.phoneBad;
      if (has("email")) { if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) e.email = t.emailBad; else if (!v.email && fld("email")?.required) e.email = t.required; }
      if (has("zip")) { if (v.zip && !/^\d{5}$/.test(v.zip)) e.zip = t.zipBad; else if (!v.zip && fld("zip")?.required) e.zip = t.required; }
      if (has("address") && fld("address")?.required && !addr.street.trim()) e.address = t.required;
      if (has("sqft") && fld("sqft")?.required && !v.sqft) e.sqft = t.required;
      if (has("note") && fld("note")?.required && !v.note.trim()) e.note = t.required;
      if (has("photos") && fld("photos")?.required && !photos.length) e.photos = t.required;
    }
    setErrs(e);
    return !Object.keys(e).length;
  }
  function next() { if (!check(cur)) return; if (step < steps.length - 1) setStep(step + 1); else submit(); }

  async function submit() {
    setSending(true); setFail("");
    const fd = new FormData();
    fd.set("company", companySlug); fd.set("form", form.slug); fd.set("lang", lang); fd.set("src", source); fd.set("t", String(t0.current));
    fd.set("website", hp.current?.value ?? "");
    fd.set("name", v.name); fd.set("phone", v.phone); fd.set("email", v.email); fd.set("zip", v.zip || addr.zip); fd.set("note", v.note); fd.set("sqft", v.sqft);
    fd.set("service", service); if (slot) fd.set("start", slot.start);
    fd.set("street", addr.street); fd.set("unit", addr.unit); fd.set("city", addr.city); fd.set("state", addr.state); fd.set("addr_zip", addr.zip);
    if (addr.lat && addr.lng) { fd.set("lat", String(addr.lat)); fd.set("lng", String(addr.lng)); }
    photos.forEach((p, i) => fd.append("photos", p.blob, `photo-${i + 1}.${p.blob.type.split("/")[1] || "jpg"}`));
    const r = await fetch("/api/book/submit", { method: "POST", body: fd }).then(async (x) => ({ status: x.status, j: await x.json().catch(() => ({})) })).catch(() => null);
    setSending(false);
    if (r?.j?.ok) { setDone(true); return; }
    if (r?.status === 429) return setFail(t.tooMany);
    if (r?.j?.fields?.length) {
      const e: Record<string, string> = {};
      (r.j.fields as string[]).forEach((k) => { e[k] = k === "phone" ? t.phoneBad : k === "email" ? t.emailBad : k === "zip" ? t.zipBad : t.required; });
      setErrs(e);
      const firstStep = (r.j.fields as string[]).includes("service") ? steps.indexOf("service") : (r.j.fields as string[]).includes("datetime") ? steps.indexOf("datetime") : steps.indexOf("details");
      if (firstStep >= 0) setStep(firstStep);
      return;
    }
    setFail(t.fail);
  }

  async function addPhotos(list: FileList | null) {
    if (!list) return;
    const room = 3 - photos.length;
    const picked = Array.from(list).filter((f) => f.type.startsWith("image/")).slice(0, room);
    const out: { blob: Blob; url: string }[] = [];
    for (const f of picked) {
      try { const c = await compressPhoto(f, { target: 400 * 1024 }); out.push({ blob: c.blob, url: URL.createObjectURL(c.blob) }); }
      catch { if (f.size < 6 * 1024 * 1024) out.push({ blob: f, url: URL.createObjectURL(f) }); }
    }
    setPhotos((p) => [...p, ...out].slice(0, 3));
  }

  const title = (lang === "es" ? form.title_es || form.title_en : form.title_en || form.title_es) || form.name;
  const intro = lang === "es" ? form.intro_es || form.intro_en : form.intro_en || form.intro_es;
  const inp = "w-full rounded-xl border bg-white px-4 py-3.5 text-[16px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 transition-shadow";
  const ring = { ["--tw-ring-color" as string]: tint(accent, 0.18) } as React.CSSProperties;
  const errCls = (k: string) => (errs[k] ? "border-red-400" : "border-slate-300 focus:border-[color:var(--acc)]");
  const Err = ({ k }: { k: string }) => (errs[k] ? <p className="mt-1.5 text-[13.5px] font-medium text-red-600">{errs[k]}</p> : null);
  const Lbl = ({ f, htmlFor }: { f?: BookField; htmlFor?: string }) => (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[15px] font-semibold text-[#0b1f3a]">{label(f)}{f && !f.required && <span className="ml-1.5 text-[13px] font-normal text-slate-400">({t.optional})</span>}</label>
  );

  return (
    <main className={`${embed ? "bg-transparent" : "min-h-screen bg-[#f4f6f8]"} px-3 py-4 sm:px-6 sm:py-10`} style={{ ["--acc" as string]: accent }}>
      <div ref={top} className="mx-auto w-full max-w-[560px] scroll-mt-4">
        {/* Encabezado: logo de la empresa + idioma */}
        <div className="mb-4 flex items-center justify-between gap-3 px-1">
          <div className="flex min-w-0 items-center gap-3">
            {logoUrl ? <img src={logoUrl} alt={company} className="max-h-12 max-w-[150px] object-contain" />
              : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[18px] font-bold text-white" style={{ background: accent }}>{company.slice(0, 1).toUpperCase()}</span>}
            {!logoUrl && <span className="truncate text-[17px] font-bold text-[#0b1f3a]">{company}</span>}
          </div>
          <div className="flex shrink-0 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200">
            {(["en", "es"] as Lang[]).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-full px-3 py-1.5 text-[13px] font-bold transition-colors ${lang === l ? "text-white" : "text-slate-500"}`} style={lang === l ? { background: accent } : undefined}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-3xl bg-white shadow-[0_10px_40px_rgba(15,40,60,0.08)] ring-1 ring-slate-200/70">
          <div className="h-1.5" style={{ background: accent }} />
          {done ? (
            <div className="px-6 py-10 text-center sm:px-10">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full" style={{ background: tint(accent, 0.12) }}>
                <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
              </span>
              <h1 className="mt-5 text-[24px] font-bold text-[#0b1f3a]">{t.thanks}</h1>
              <p className="mx-auto mt-2 max-w-sm text-[16px] leading-relaxed text-slate-600">{(lang === "es" ? form.thanks_es || form.thanks_en : form.thanks_en || form.thanks_es) || t.thanksText}</p>
              {v.email && <p className="mt-2 text-[14px] text-slate-500">{fill(t.sentTo, { email: v.email })}</p>}
              <p className="mx-auto mt-5 max-w-sm rounded-xl bg-slate-50 px-4 py-3 text-[13.5px] text-slate-600">{t.notConfirmed}</p>
              <div className="mt-6 flex flex-col items-center gap-3">
                {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="flex h-12 w-full max-w-xs items-center justify-center gap-2 rounded-xl text-[16px] font-semibold text-white" style={{ background: accent }}>
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><path d="M3.6 2.5h3l1.4 3.6-1.9 1.3a10 10 0 0 0 4.5 4.5l1.3-1.9 3.6 1.4v3c0 .9-.7 1.6-1.6 1.6C8 16 4 12 3.9 4.1c0-.9.7-1.6 1.6-1.6z" /></svg>{t.call} · {phone}</a>}
                <button type="button" onClick={() => { setDone(false); setStep(0); setService(""); setSlot(null); setV({ name: "", phone: "", email: "", zip: "", note: "", sqft: "" }); setAddr({ street: "", unit: "", city: "", state: "", zip: "" }); setPhotos([]); t0.current = Date.now(); }}
                  className="text-[14.5px] font-semibold" style={{ color: accent }}>{t.another}</button>
              </div>
            </div>
          ) : (
            <div className="px-5 pb-6 pt-6 sm:px-8 sm:pb-8">
              <h1 className="text-[23px] font-bold leading-tight text-[#0b1f3a] sm:text-[26px]">{title}</h1>
              {intro && step === 0 && <p className="mt-1.5 text-[15.5px] leading-relaxed text-slate-600">{intro}</p>}
              {steps.length > 1 && (
                <div className="mt-4">
                  <div className="flex gap-1.5">{steps.map((_, i) => <span key={i} className="h-1.5 flex-1 rounded-full transition-colors" style={{ background: i <= step ? accent : "#e2e8f0" }} />)}</div>
                  <p className="mt-1.5 text-[12.5px] font-medium text-slate-400">{fill(t.step, { a: step + 1, b: steps.length })}</p>
                </div>
              )}

              {/* Trampa para robots: invisible para personas */}
              <input ref={hp} name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />

              <div className="mt-5">
                {cur === "service" && (
                  <div>
                    <p className="mb-3 text-[17px] font-semibold text-[#0b1f3a]">{label(fld("service")) || t.pickService}</p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {form.services.map((s) => {
                        const on = service === s.en;
                        return (
                          <button key={s.en} type="button" onClick={() => { setService(s.en); setErrs({}); }}
                            className="flex min-h-[56px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[16px] font-semibold transition-all active:scale-[0.98]"
                            style={{ borderColor: on ? accent : "#e2e8f0", background: on ? tint(accent, 0.07) : "#fff", color: "#0b1f3a" }}>
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: on ? accent : "#cbd5e1", background: on ? accent : "transparent" }}>
                              {on && <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-white" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3.2 3L15 6.5" /></svg>}
                            </span>{svcName(s)}
                          </button>
                        );
                      })}
                    </div>
                    <Err k="service" />
                  </div>
                )}

                {cur === "datetime" && (
                  <div>
                    {days.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-4 text-[15px] text-slate-600">{t.noDays}</p>
                      : !timeOpen ? (
                        <>
                          <p className="mb-3 text-[17px] font-semibold text-[#0b1f3a]">{t.pickDay}</p>
                          <MonthCalendar days={days} today={today} value={day} accent={accent} lang={lang}
                            onPick={(d) => { setDay(d); setSlot(null); setErrs({}); setTimeOpen(true); }} />
                        </>
                      ) : (
                        <div className="animate-[bp-pop-in_0.2s_ease-out]">
                          <button type="button" onClick={() => setTimeOpen(false)} className="mb-3 flex items-center gap-1.5 text-[14.5px] font-semibold" style={{ color: accent }}>
                            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5 7 10l5 5" /></svg>{t.changeDay}
                          </button>
                          <p className="text-[17px] font-semibold text-[#0b1f3a] first-letter:uppercase">{dayLong(day)}</p>
                          <p className="mb-3 mt-0.5 text-[14.5px] text-slate-500">{t.pickTime}</p>
                          <div className="grid gap-2.5">
                            {(days.find((d) => d.day === day)?.slots ?? []).map((s) => {
                              const on = slot?.start === s.start;
                              return (
                                <button key={s.start} type="button" onClick={() => { setSlot(s); setErrs({}); if (step < steps.length - 1) setTimeout(() => setStep(step + 1), 180); }}
                                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border-2 px-3 text-[16px] font-semibold transition-all active:scale-[0.98]"
                                  style={{ borderColor: on ? accent : "#e2e8f0", background: on ? tint(accent, 0.08) : "#fff", color: "#0b1f3a" }}>
                                  <svg viewBox="0 0 20 20" className="h-4 w-4 opacity-60" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10" cy="10" r="7" /><path d="M10 6.5V10l2.5 1.5" /></svg>
                                  {tm(s.start)} – {tm(s.end)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    <Err k="datetime" />
                  </div>
                )}

                {cur === "details" && (
                  <div className="space-y-4">
                    <p className="text-[17px] font-semibold text-[#0b1f3a]">{t.details}</p>
                    {shown.filter((f) => !["service", "datetime"].includes(f.key)).map((f) => {
                      switch (f.key) {
                        case "name": return <div key="name"><Lbl f={f} htmlFor="b-name" /><input id="b-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoComplete="name" maxLength={80} className={`${inp} ${errCls("name")}`} style={ring} /><Err k="name" /></div>;
                        case "phone": return <div key="phone"><Lbl f={f} htmlFor="b-phone" /><input id="b-phone" type="tel" inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: fmtPhone(e.target.value) })} autoComplete="tel" placeholder="(214) 555-0123" className={`${inp} ${errCls("phone")}`} style={ring} /><Err k="phone" /></div>;
                        case "email": return <div key="email"><Lbl f={f} htmlFor="b-email" /><input id="b-email" type="email" inputMode="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} autoComplete="email" maxLength={120} className={`${inp} ${errCls("email")}`} style={ring} /><Err k="email" /></div>;
                        case "zip": return <div key="zip"><Lbl f={f} htmlFor="b-zip" /><input id="b-zip" inputMode="numeric" value={v.zip} onChange={(e) => setV({ ...v, zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} autoComplete="postal-code" className={`${inp} ${errCls("zip")} max-w-[12rem]`} style={ring} /><Err k="zip" /></div>;
                        case "address": return <div key="address"><Lbl f={f} /><AddressInput companySlug={companySlug} formSlug={form.slug} value={addr} onChange={(a) => { setAddr(a); if (a.zip && !v.zip) setV((x) => ({ ...x, zip: a.zip })); }} cls={`${inp} ${errCls("address")}`} ring={ring} t={t} /><Err k="address" /></div>;
                        case "sqft": return <div key="sqft"><Lbl f={f} htmlFor="b-sqft" /><input id="b-sqft" inputMode="numeric" value={v.sqft} onChange={(e) => setV({ ...v, sqft: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder={t.sqftPh} className={`${inp} ${errCls("sqft")} max-w-[12rem]`} style={ring} /><Err k="sqft" /></div>;
                        case "note": return <div key="note"><Lbl f={f} htmlFor="b-note" /><textarea id="b-note" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} rows={3} maxLength={1000} className={`${inp} ${errCls("note")} resize-y`} style={ring} /><Err k="note" /></div>;
                        case "photos": return (
                          <div key="photos"><Lbl f={f} />
                            <div className="flex flex-wrap gap-2.5">
                              {photos.map((p, i) => (
                                <span key={p.url} className="relative h-20 w-20 overflow-hidden rounded-xl ring-1 ring-slate-200">
                                  <img src={p.url} alt="" className="h-full w-full object-cover" />
                                  <button type="button" onClick={() => setPhotos((l) => l.filter((_, j) => j !== i))} aria-label="Remove" className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white">
                                    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                                  </button>
                                </span>
                              ))}
                              {photos.length < 3 && (
                                <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-[11.5px] font-semibold text-slate-500 hover:border-slate-400">
                                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>{t.addPhotos}
                                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                                </label>
                              )}
                            </div>
                            <p className="mt-1.5 text-[12.5px] text-slate-400">{t.photosHint}</p><Err k="photos" />
                          </div>
                        );
                        default: return null;
                      }
                    })}
                    <p className="text-[12.5px] text-slate-400">{t.privacy}</p>
                  </div>
                )}
              </div>

              {fail && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-[14px] font-medium text-red-700">{fail}</p>}

              <div className="mt-6 flex gap-2.5">
                {step > 0 && <button type="button" onClick={() => { setErrs({}); if (cur === "datetime" && timeOpen) setTimeOpen(false); else { setStep(step - 1); if (steps[step - 1] === "datetime") setTimeOpen(Boolean(day)); } }} className="h-[52px] rounded-2xl border-2 border-slate-200 px-5 text-[16px] font-semibold text-slate-600 transition-colors hover:bg-slate-50">{t.back}</button>}
                <button type="button" onClick={next} disabled={sending} className="h-[52px] flex-1 rounded-2xl text-[16.5px] font-bold text-white shadow-sm transition-all hover:brightness-95 active:scale-[0.99] disabled:opacity-60" style={{ background: accent }}>
                  {step < steps.length - 1 ? t.next : sending ? t.sending : t.send}
                </button>
              </div>
            </div>
          )}
        </div>
        {!embed && (
          <p className="mt-5 text-center text-[12.5px] text-slate-400">
            {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="font-medium text-slate-500 hover:underline">{company} · {phone}</a>}
            {!whiteLabel && <span className="block pt-1">{t.powered} <a href="https://brightproapp.com" target="_blank" rel="noreferrer" className="font-semibold text-[#0f766e]">BrightPro</a></span>}
          </p>
        )}
      </div>
    </main>
  );
}

// Dirección con el autocompletar de Google (si la empresa lo tiene encendido); si no, se escribe a mano
function AddressInput({ companySlug, formSlug, value, onChange, cls, ring, t }: {
  companySlug: string; formSlug: string; value: Addr; onChange: (a: Addr) => void; cls: string; ring: React.CSSProperties; t: (typeof TX)["en"];
}) {
  const [q, setQ] = useState(value.street);
  const [list, setList] = useState<Sug[]>([]);
  const [off, setOff] = useState(false);
  const session = useRef(sess());
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const call = (body: Record<string, unknown>) => fetch("/api/book/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company: companySlug, form: formSlug, session: session.current, ...body }) }).then((r) => r.json()).catch(() => ({ off: true }));
  function type(text: string) {
    setQ(text); onChange({ ...value, street: text, city: "", state: "", lat: null, lng: null });
    clearTimeout(timer.current);
    if (off || text.trim().length < 3) { setList([]); return; }
    timer.current = setTimeout(async () => { const r = await call({ op: "search", input: text }); if (r.off) { setOff(true); setList([]); } else setList(r.suggestions ?? []); }, 280);
  }
  async function pick(s: Sug | null) {
    if (!s) return;
    setList([]);
    const r = await call({ op: "pick", id: s.id });
    session.current = sess();
    if (r.address) { setQ(r.address.street || s.main); onChange({ ...value, street: r.address.street || s.main, city: r.address.city, state: r.address.state, zip: r.address.zip, lat: r.lat, lng: r.lng }); }
    else { setQ(s.main); onChange({ ...value, street: s.main }); }
  }
  return (
    <div className="space-y-2.5">
      <Combobox value={null as Sug | null} onChange={pick}>
        <div className="relative">
          <ComboboxInput value={q} onChange={(e) => type(e.target.value)} autoComplete="street-address" placeholder={t.streetPh} className={cls} style={ring} />
          {list.length > 0 && (
            <ComboboxOptions static className="absolute left-0 right-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_12px_32px_rgba(15,40,60,0.14)]">
              {list.map((s) => (
                <ComboboxOption key={s.id} value={s} className="cursor-pointer px-4 py-3 data-[focus]:bg-slate-50">
                  <span className="block text-[15px] font-medium text-[#0b1f3a]">{s.main}</span><span className="block text-[13px] text-slate-500">{s.secondary}</span>
                </ComboboxOption>
              ))}
            </ComboboxOptions>
          )}
        </div>
      </Combobox>
      {(value.city || value.street) && (
        <div className="grid grid-cols-[1fr_auto] gap-2.5">
          {value.city ? <p className="self-center truncate text-[13.5px] text-slate-500">{[value.city, value.state, value.zip].filter(Boolean).join(", ")}</p> : <span />}
          <input value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value.slice(0, 30) })} placeholder={t.unit} className={`${cls} !w-36 !py-3`} style={ring} />
        </div>
      )}
    </div>
  );
}

// Calendario del mes completo: los días que ya pasaron o que no se pueden reservar salen en gris.
// No muestra la agenda de la empresa, solo qué días tienen horario libre.
function MonthCalendar({ days, today, value, accent, lang, onPick }: {
  days: { day: string; slots: Slot[] }[]; today: string; value: string; accent: string; lang: Lang; onPick: (d: string) => void;
}) {
  const open = useMemo(() => new Set(days.map((d) => d.day)), [days]);
  const first = (days[0]?.day ?? today).slice(0, 7), last = (days[days.length - 1]?.day ?? today).slice(0, 7);
  const [ym, setYm] = useState((value || days[0]?.day || today).slice(0, 7));
  const [y, m] = ym.split("-").map(Number);
  const tag = lang === "es" ? "es-US" : "en-US";
  const raw = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(tag, { month: "long", year: "numeric", timeZone: "UTC" });
  const title = raw.charAt(0).toUpperCase() + raw.slice(1);
  const heads = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 1, 1 + i)).toLocaleDateString(tag, { weekday: "narrow", timeZone: "UTC" })); // 1 feb 2026 = domingo
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setYm(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`); };
  const [prevL, nextL] = TX[lang].months.split("|");
  const arrow = "flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-25 disabled:hover:bg-transparent";
  return (
    <div className="rounded-2xl border border-slate-200 p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} disabled={ym <= first} aria-label={prevL} className={arrow}><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5 7 10l5 5" /></svg></button>
        <p className="text-[16.5px] font-bold text-[#0b1f3a]">{title}</p>
        <button type="button" onClick={() => shift(1)} disabled={ym >= last} aria-label={nextL} className={arrow}><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="m8 5 5 5-5 5" /></svg></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {heads.map((h, i) => <span key={i} className="pb-1 text-[12.5px] font-semibold uppercase text-slate-400">{h}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = `${ym}-${String(i + 1).padStart(2, "0")}`;
          const can = open.has(d), on = d === value, isToday = d === today;
          return (
            <button key={d} type="button" disabled={!can} onClick={() => onPick(d)} aria-pressed={on}
              className={`relative mx-auto flex aspect-square w-full max-w-[46px] items-center justify-center rounded-full text-[15.5px] transition-all ${can ? "font-bold active:scale-90" : "cursor-not-allowed font-medium text-slate-300"}`}
              style={on ? { background: accent, color: "#fff" } : can ? { background: tint(accent, 0.09), color: "#0b1f3a" } : undefined}>
              {i + 1}
              {isToday && !on && <span className="absolute bottom-1 h-1 w-1 rounded-full" style={{ background: can ? accent : "#cbd5e1" }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Combobox, ComboboxInput, ComboboxOption, ComboboxOptions } from "@headlessui/react";
import { HALF, type BookField, type BookingForm, type BookService, type FieldKey, type Slot } from "@/lib/booking";
import { compressPhoto } from "@/lib/photo-compress";

// =====================================================================
// Paso 9.2b · Formulario público como VENTANA sobre un fondo gris (estilo de las apps de reservas).
// Pasos: 1) ¿En qué le ayudamos? (servicio)  2) Sus datos  3) Día y hora → Reservar.
// Logo y color de la empresa. La X regresa a donde estaba el cliente (Google, Facebook, la página web…).
// =====================================================================
type Lang = "en" | "es";
const TX = {
  en: {
    next: "Next", back: "Back", send: "Book now", sending: "Sending…", close: "Close", optional: "optional",
    whatNeed: "What can we do for you?", details: "Your contact details", when: "Pick a date and time",
    pickDay: "Select a date", pickTime: "Select a time", pickDayFirst: "Pick a day to see the available times.",
    noDays: "No online times available right now — send your request and we'll call you to schedule.",
    otherTime: "Prefer another time? Tell us (optional)", otherPh: "e.g. after 5 PM",
    required: "Required", phoneBad: "Enter a valid phone number", emailBad: "Enter a valid email", zipBad: "Enter a 5-digit ZIP code",
    addPhotos: "Add photos", streetPh: "Start typing your address", unit: "Apt / Unit",
    thanks: "Request sent!", thanksText: "Thanks! We received your request and will contact you shortly to confirm.", sentTo: "We sent a copy to {email}.",
    another: "Send another request", call: "Call us", notConfirmed: "This is a request — your visit is confirmed once we contact you.",
    tooMany: "Too many requests in a short time. Please call us instead.", fail: "Something went wrong. Please try again.", powered: "Powered by",
    sqftPh: "e.g. 1,800", privacy: "We'll only use your info to contact you about this request.", from: "from", months: "Previous month|Next month", done: "Back to the website",
  },
  es: {
    next: "Siguiente", back: "Atrás", send: "Reservar", sending: "Enviando…", close: "Cerrar", optional: "opcional",
    whatNeed: "¿En qué le podemos ayudar?", details: "Sus datos de contacto", when: "Elija fecha y hora",
    pickDay: "Elija una fecha", pickTime: "Elija una hora", pickDayFirst: "Elija un día para ver los horarios disponibles.",
    noDays: "Por ahora no hay horarios en línea: envíe su solicitud y le llamamos para agendar.",
    otherTime: "¿Prefiere otra hora? Escríbala (opcional)", otherPh: "ej. después de las 5 p. m.",
    required: "Obligatorio", phoneBad: "Escriba un teléfono válido", emailBad: "Escriba un correo válido", zipBad: "Escriba un código postal de 5 dígitos",
    addPhotos: "Agregar fotos", streetPh: "Empiece a escribir su dirección", unit: "Apto / Unidad",
    thanks: "¡Solicitud enviada!", thanksText: "¡Gracias! Recibimos su solicitud y le contactaremos pronto para confirmar.", sentTo: "Le enviamos una copia a {email}.",
    another: "Enviar otra solicitud", call: "Llámenos", notConfirmed: "Esto es una solicitud: su cita queda confirmada cuando le contactemos.",
    tooMany: "Demasiadas solicitudes en poco tiempo. Por favor llámenos.", fail: "Algo salió mal. Intente de nuevo.", powered: "Con tecnología de",
    sqftPh: "ej. 1,800", privacy: "Solo usaremos sus datos para contactarle sobre esta solicitud.", from: "desde", months: "Mes anterior|Mes siguiente", done: "Volver a la página",
  },
};
type T = (typeof TX)["en"];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const sess = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
const tint = (hex: string, a: number) => { const h = hex.replace("#", ""); return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`; };
const fmtPhone = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 10); return d.length < 4 ? d : d.length < 7 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; };
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

type Addr = { street: string; unit: string; city: string; state: string; zip: string; lat?: number | null; lng?: number | null };
type Sug = { id: string; main: string; secondary: string };
type Step = "service" | "contact" | "datetime";

export default function BookingPublic({ companySlug, form, company, logoUrl, phone, website, accent, whiteLabel, initialLang, source, embed, days, timezone, today }: {
  companySlug: string; form: BookingForm; company: string; logoUrl: string | null; phone: string | null; website: string | null; accent: string; whiteLabel: boolean;
  initialLang: Lang; source: string; embed: boolean; days: { day: string; slots: Slot[] }[]; timezone: string; today: string;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = TX[lang];
  const shown = useMemo(() => form.fields.filter((f) => f.show), [form.fields]);
  const fld = (k: FieldKey) => shown.find((f) => f.key === k);
  const label = (f?: BookField) => (f ? (lang === "es" ? f.label_es || f.label_en : f.label_en || f.label_es) : "");
  const t0 = useRef(Date.now());

  const steps = useMemo(() => {
    const out: Step[] = [];
    if (shown.some((f) => f.key === "service") && form.services.length) out.push("service");
    out.push("contact");
    if (shown.some((f) => f.key === "datetime")) out.push("datetime");
    return out;
  }, [shown, form.services.length]);
  const [step, setStep] = useState(0);
  const cur = steps[step];
  const last = step === steps.length - 1;

  const [service, setService] = useState("");
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [other, setOther] = useState("");
  const [v, setV] = useState({ name: "", phone: "", email: "", zip: "", note: "", sqft: "" });
  const [addr, setAddr] = useState<Addr>({ street: "", unit: "", city: "", state: "", zip: "" });
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState("");
  const hp = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const timesRef = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [step, done]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { document.body.style.overflow = embed ? "" : "hidden"; return () => { document.body.style.overflow = ""; }; }, [embed]);

  // La X regresa a donde estaba (Google, Facebook, la página…); si se abrió en otra pestaña, la cierra; si no, va a la página de la empresa
  function close() {
    if (window.history.length > 1 && document.referrer) { window.history.back(); return; }
    if (window.opener) { window.close(); return; }
    if (website) window.location.href = website; else window.history.back();
  }
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape" && !embed) close(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }); // eslint-disable-line react-hooks/exhaustive-deps

  const svcName = (s: BookService) => (lang === "es" ? s.es || s.en : s.en || s.es);
  const svcDesc = (s: BookService) => (lang === "es" ? s.desc_es || s.desc_en : s.desc_en || s.desc_es) || "";
  const tm = (iso: string) => new Date(iso).toLocaleTimeString(lang === "es" ? "es-US" : "en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });
  const dayLong = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  function check(s: Step): boolean {
    const e: Record<string, string> = {};
    if (s === "service" && fld("service")?.required && !service) e.service = t.required;
    if (s === "datetime" && fld("datetime")?.required && days.length && !slot && !other.trim()) e.datetime = day ? t.pickTime : t.pickDay;
    if (s === "contact") {
      const req = (k: FieldKey) => Boolean(fld(k)?.required);
      if (fld("name") && req("name") && v.name.trim().length < 2) e.name = t.required;
      const d = v.phone.replace(/\D/g, "");
      if (fld("phone")) { if (d && d.length < 10) e.phone = t.phoneBad; else if (!d && req("phone")) e.phone = t.required; }
      if (fld("email")) { if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) e.email = t.emailBad; else if (!v.email && req("email")) e.email = t.required; }
      if (fld("zip")) { if (v.zip && !/^\d{5}$/.test(v.zip)) e.zip = t.zipBad; else if (!v.zip && req("zip")) e.zip = t.required; }
      if (fld("address") && req("address") && !addr.street.trim()) e.address = t.required;
      if (fld("sqft") && req("sqft") && !v.sqft) e.sqft = t.required;
      if (fld("note") && req("note") && !v.note.trim()) e.note = t.required;
      if (fld("photos") && req("photos") && !photos.length) e.photos = t.required;
      if (!d && !v.email.trim() && !e.phone && !e.email) e[fld("phone") ? "phone" : "email"] = t.required;
    }
    setErrs(e);
    return !Object.keys(e).length;
  }
  function next() { if (!check(cur)) return; if (!last) setStep(step + 1); else submit(); }

  async function submit() {
    setSending(true); setFail("");
    const fd = new FormData();
    fd.set("company", companySlug); fd.set("form", form.slug); fd.set("lang", lang); fd.set("src", source); fd.set("t", String(t0.current));
    fd.set("website", hp.current?.value ?? "");
    const timeNote = other.trim() ? `${lang === "es" ? "Hora preferida" : "Preferred time"}: ${other.trim()}${day && !slot ? ` (${dayLong(day)})` : ""}` : "";
    const note = [v.note.trim(), timeNote].filter(Boolean).join("\n");
    fd.set("name", v.name); fd.set("phone", v.phone); fd.set("email", v.email); fd.set("zip", v.zip || addr.zip); fd.set("note", note); fd.set("sqft", v.sqft);
    fd.set("service", service); if (slot) fd.set("start", slot.start);
    fd.set("street", addr.street); fd.set("unit", addr.unit); fd.set("city", addr.city); fd.set("state", addr.state); fd.set("addr_zip", addr.zip);
    if (addr.lat && addr.lng) { fd.set("lat", String(addr.lat)); fd.set("lng", String(addr.lng)); }
    photos.forEach((p, i) => fd.append("photos", p.blob, `photo-${i + 1}.${p.blob.type.split("/")[1] || "jpg"}`));
    const r = await fetch("/api/book/submit", { method: "POST", body: fd }).then(async (x) => ({ status: x.status, j: await x.json().catch(() => ({})) })).catch(() => null);
    setSending(false);
    if (r?.j?.ok) { setDone(true); return; }
    if (r?.status === 429) return setFail(t.tooMany);
    if (r?.j?.fields?.length) {
      const f = r.j.fields as string[];
      const e: Record<string, string> = {};
      f.forEach((k) => { e[k] = k === "phone" ? t.phoneBad : k === "email" ? t.emailBad : k === "zip" ? t.zipBad : t.required; });
      setErrs(e);
      const at = f.includes("service") ? steps.indexOf("service") : f.some((k) => k !== "datetime") ? steps.indexOf("contact") : steps.indexOf("datetime");
      if (at >= 0) setStep(at);
      return;
    }
    setFail(t.fail);
  }

  async function addPhotos(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith("image/")).slice(0, 3 - photos.length);
    const out: { blob: Blob; url: string }[] = [];
    for (const f of picked) {
      try { const c = await compressPhoto(f, { target: 400 * 1024 }); out.push({ blob: c.blob, url: URL.createObjectURL(c.blob) }); }
      catch { if (f.size < 6 * 1024 * 1024) out.push({ blob: f, url: URL.createObjectURL(f) }); }
    }
    setPhotos((p) => [...p, ...out].slice(0, 3));
  }
  function reset() {
    setDone(false); setStep(0); setService(""); setDay(""); setSlot(null); setOther(""); setPhotos([]);
    setV({ name: "", phone: "", email: "", zip: "", note: "", sqft: "" }); setAddr({ street: "", unit: "", city: "", state: "", zip: "" }); t0.current = Date.now();
  }

  const title = (lang === "es" ? form.title_es || form.title_en : form.title_en || form.title_es) || form.name;
  const intro = lang === "es" ? form.intro_es || form.intro_en : form.intro_en || form.intro_es;
  const ring = { ["--tw-ring-color" as string]: tint(accent, 0.16) } as React.CSSProperties;
  const inp = "h-11 w-full rounded-lg border bg-white px-3.5 text-[14.5px] text-slate-900 placeholder:text-slate-400 transition-shadow focus:outline-none focus:ring-4";
  const bc = (k: string) => (errs[k] ? "border-red-400" : "border-slate-300 focus:border-[color:var(--acc)]");
  const Err = ({ k }: { k: string }) => (errs[k] ? <p className="mt-1 text-[12.5px] font-medium text-red-600">{errs[k]}</p> : null);
  const Lbl = ({ f, htmlFor }: { f?: BookField; htmlFor?: string }) => (
    <label htmlFor={htmlFor} className="mb-1 block text-[13px] font-semibold text-slate-700">
      {label(f)}{f?.required ? <span className="text-red-500"> *</span> : <span className="ml-1 font-normal text-slate-400">({t.optional})</span>}
    </label>
  );
  const heading = cur === "service" ? t.whatNeed : cur === "contact" ? t.details : t.when;
  const picked = form.services.find((s) => s.en === service);

  const card = (
    <div role="dialog" aria-modal aria-label={title}
      className={`relative flex w-full flex-col overflow-hidden bg-white ${embed ? "min-h-[640px] rounded-2xl ring-1 ring-slate-200" : "h-[100dvh] sm:h-auto sm:max-h-[min(820px,94vh)] sm:max-w-[600px] sm:rounded-2xl sm:shadow-[0_24px_70px_rgba(15,23,42,0.35)]"} animate-[bp-pop-in_0.22s_ease-out]`}
      style={{ ["--acc" as string]: accent }}>
      {/* Encabezado: logo centrado, idioma y cerrar */}
      <div className="relative shrink-0 px-5 pb-3 pt-4 sm:px-7">
        <div className="flex min-h-[48px] items-center justify-center">
          {logoUrl ? <img src={logoUrl} alt={company} className="max-h-12 max-w-[170px] object-contain" />
            : <span className="text-[17px] font-bold text-[#0b1f3a]">{company}</span>}
        </div>
        <div className="absolute left-4 top-4 flex rounded-full bg-slate-100 p-0.5 sm:left-6">
          {(["en", "es"] as Lang[]).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold transition-colors ${lang === l ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{l.toUpperCase()}</button>
          ))}
        </div>
        {!embed && (
          <button type="button" onClick={close} aria-label={t.close} className="group absolute right-3 top-3.5 flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 sm:right-5">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
        )}
        {!done && (
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full transition-all duration-300" style={{ width: `${((step + 1) / (steps.length + 1)) * 100}%`, background: accent }} />
          </div>
        )}
      </div>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-7">
        {done ? (
          <div className="py-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full" style={{ background: tint(accent, 0.12) }}>
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke={accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            </span>
            <h1 className="mt-4 text-[21px] font-bold text-[#0b1f3a]">{t.thanks}</h1>
            <p className="mx-auto mt-1.5 max-w-sm text-[14.5px] leading-relaxed text-slate-600">{(lang === "es" ? form.thanks_es || form.thanks_en : form.thanks_en || form.thanks_es) || t.thanksText}</p>
            {(picked || slot) && (
              <div className="mx-auto mt-4 max-w-sm rounded-xl border border-slate-200 px-4 py-3 text-left text-[13.5px]">
                {picked && <p className="font-semibold text-[#0b1f3a]">{svcName(picked)}</p>}
                {slot && <p className="text-slate-600 first-letter:uppercase">{dayLong(day)} · {tm(slot.start)} – {tm(slot.end)}</p>}
              </div>
            )}
            {v.email && <p className="mt-3 text-[13px] text-slate-500">{fill(t.sentTo, { email: v.email })}</p>}
            <p className="mx-auto mt-3 max-w-sm text-[12.5px] text-slate-400">{t.notConfirmed}</p>
            <div className="mt-5 flex flex-col items-center gap-2.5">
              {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="flex h-10 items-center gap-2 rounded-lg px-5 text-[14px] font-semibold text-white" style={{ background: accent }}>
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><path d="M3.6 2.5h3l1.4 3.6-1.9 1.3a10 10 0 0 0 4.5 4.5l1.3-1.9 3.6 1.4v3c0 .9-.7 1.6-1.6 1.6C8 16 4 12 3.9 4.1c0-.9.7-1.6 1.6-1.6z" /></svg>{t.call} · {phone}</a>}
              {!embed && <button type="button" onClick={close} className="text-[13.5px] font-semibold text-slate-600 hover:underline">{t.done}</button>}
              <button type="button" onClick={reset} className="text-[13.5px] font-semibold hover:underline" style={{ color: accent }}>{t.another}</button>
            </div>
          </div>
        ) : (
          <>
            {step === 0 && <p className="text-[12.5px] font-semibold uppercase tracking-wide text-slate-400">{title}</p>}
            <h1 className="mt-0.5 text-[21px] font-bold leading-tight text-[#0b1f3a] sm:text-[22px]">{heading}</h1>
            {step === 0 && intro && <p className="mt-1 text-[14px] leading-relaxed text-slate-500">{intro}</p>}
            {cur !== "service" && picked && (
              <button type="button" onClick={() => setStep(steps.indexOf("service"))} className="mt-2 inline-flex max-w-full items-center gap-2 rounded-full bg-slate-100 py-1 pl-3 pr-2 text-[12.5px] font-medium text-slate-700 hover:bg-slate-200">
                <span className="truncate">{svcName(picked)}</span>{picked.price ? <span className="text-slate-500">{usd(picked.price)}</span> : null}
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M13.5 4.5 15.5 6.5 8 14H6v-2z" /></svg>
              </button>
            )}
            <input ref={hp} name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />

            <div className="mt-4">
              {cur === "service" && (
                <div className="space-y-2.5">
                  {form.services.map((s) => {
                    const on = service === s.en; const d = svcDesc(s);
                    return (
                      <button key={s.en} type="button" onClick={() => { setService(s.en); setErrs({}); setTimeout(() => setStep((x) => x + 1), 160); }}
                        className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition-all hover:border-slate-400 hover:shadow-sm active:scale-[0.99]"
                        style={on ? { borderColor: accent, boxShadow: `0 0 0 3px ${tint(accent, 0.14)}` } : undefined}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold text-[#0b1f3a]">{svcName(s)}</span>
                          {d && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-slate-500">{d}</span>}
                        </span>
                        {s.price ? <span className="shrink-0 text-right text-[14.5px] font-semibold text-[#0b1f3a]"><span className="block text-[10.5px] font-medium uppercase text-slate-400">{t.from}</span>{usd(s.price)}</span> : null}
                        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m8 5 5 5-5 5" /></svg>
                      </button>
                    );
                  })}
                  <Err k="service" />
                </div>
              )}

              {cur === "contact" && (
                <div className="grid grid-cols-1 gap-x-3 gap-y-3.5 sm:grid-cols-2">
                  {shown.filter((f) => f.key !== "service" && f.key !== "datetime").map((f) => {
                    const span = HALF.includes(f.key) ? "" : "sm:col-span-2";
                    switch (f.key) {
                      case "name": return <div key="name" className={span}><Lbl f={f} htmlFor="b-name" /><input id="b-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoComplete="name" maxLength={80} className={`${inp} ${bc("name")}`} style={ring} /><Err k="name" /></div>;
                      case "phone": return <div key="phone" className={span}><Lbl f={f} htmlFor="b-phone" /><input id="b-phone" type="tel" inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: fmtPhone(e.target.value) })} autoComplete="tel" placeholder="(214) 555-0123" className={`${inp} ${bc("phone")}`} style={ring} /><Err k="phone" /></div>;
                      case "email": return <div key="email" className={span}><Lbl f={f} htmlFor="b-email" /><input id="b-email" type="email" inputMode="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} autoComplete="email" maxLength={120} className={`${inp} ${bc("email")}`} style={ring} /><Err k="email" /></div>;
                      case "zip": return <div key="zip" className={span}><Lbl f={f} htmlFor="b-zip" /><input id="b-zip" inputMode="numeric" value={v.zip} onChange={(e) => setV({ ...v, zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} autoComplete="postal-code" className={`${inp} ${bc("zip")}`} style={ring} /><Err k="zip" /></div>;
                      case "sqft": return <div key="sqft" className={span}><Lbl f={f} htmlFor="b-sqft" /><input id="b-sqft" inputMode="numeric" value={v.sqft} onChange={(e) => setV({ ...v, sqft: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder={t.sqftPh} className={`${inp} ${bc("sqft")}`} style={ring} /><Err k="sqft" /></div>;
                      case "address": return <div key="address" className={span}><Lbl f={f} /><AddressInput companySlug={companySlug} formSlug={form.slug} value={addr} onChange={(a) => { setAddr(a); if (a.zip && !v.zip) setV((x) => ({ ...x, zip: a.zip })); }} cls={`${inp} ${bc("address")}`} ring={ring} t={t} /><Err k="address" /></div>;
                      case "note": return <div key="note" className={span}><Lbl f={f} htmlFor="b-note" /><textarea id="b-note" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} rows={3} maxLength={1000} className={`${inp} ${bc("note")} h-auto resize-y py-2.5`} style={ring} /><Err k="note" /></div>;
                      case "photos": return (
                        <div key="photos" className={span}><Lbl f={f} />
                          <div className="flex flex-wrap gap-2">
                            {photos.map((p, i) => (
                              <span key={p.url} className="relative h-16 w-16 overflow-hidden rounded-lg ring-1 ring-slate-200">
                                <img src={p.url} alt="" className="h-full w-full object-cover" />
                                <button type="button" onClick={() => setPhotos((l) => l.filter((_, j) => j !== i))} aria-label="Remove" className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white">
                                  <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                                </button>
                              </span>
                            ))}
                            {photos.length < 3 && (
                              <label className="flex h-16 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 text-[13px] font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50">
                                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>{t.addPhotos} ({photos.length}/3)
                                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                              </label>
                            )}
                          </div><Err k="photos" />
                        </div>
                      );
                      default: return null;
                    }
                  })}
                  <p className="text-[12px] text-slate-400 sm:col-span-2">{t.privacy}</p>
                </div>
              )}

              {cur === "datetime" && (
                days.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-4 text-[14px] text-slate-600">{t.noDays}</p> : (
                  <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
                    <div>
                      <p className="mb-2 text-[13.5px] font-semibold text-slate-700">{t.pickDay}</p>
                      <MonthCalendar days={days} today={today} value={day} accent={accent} lang={lang}
                        onPick={(d) => { setDay(d); setSlot(null); setErrs({}); setTimeout(() => timesRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60); }} />
                    </div>
                    <div ref={timesRef} className="min-w-0">
                      <p className="mb-2 text-[13.5px] font-semibold text-slate-700">{t.pickTime}</p>
                      {day ? (
                        <>
                          <p className="mb-2 text-[13px] text-slate-500 first-letter:uppercase">{dayLong(day)}</p>
                          <div className="grid max-h-[268px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-1">
                            {(days.find((d) => d.day === day)?.slots ?? []).map((s) => {
                              const on = slot?.start === s.start;
                              return (
                                <button key={s.start} type="button" onClick={() => { setSlot(s); setErrs({}); }}
                                  className="h-10 rounded-lg border px-2 text-[13.5px] font-semibold transition-all active:scale-[0.98]"
                                  style={{ borderColor: on ? accent : "#e2e8f0", background: on ? accent : "#fff", color: on ? "#fff" : "#0b1f3a" }}>
                                  {tm(s.start)} – {tm(s.end)}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      ) : <p className="rounded-lg bg-slate-50 px-3 py-3 text-[13px] text-slate-500">{t.pickDayFirst}</p>}
                      <label className="mt-3 block text-[12.5px] font-medium text-slate-500">{t.otherTime}
                        <input value={other} onChange={(e) => setOther(e.target.value.slice(0, 80))} placeholder={t.otherPh} className={`${inp} mt-1 !h-10 border-slate-300 !text-[13.5px] focus:border-[color:var(--acc)]`} style={ring} />
                      </label>
                      <Err k="datetime" />
                    </div>
                  </div>
                )
              )}
            </div>
            {fail && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-[13.5px] font-medium text-red-700">{fail}</p>}
          </>
        )}
      </div>

      {/* Pie fijo: Atrás · Siguiente / Reservar · Con tecnología de BrightPro */}
      <div className="shrink-0 border-t border-slate-100 bg-white px-5 pb-3 pt-3 sm:px-7">
        {!done && !(cur === "service" && step === 0 && !service) && (
          <div className="flex gap-2.5">
            {step > 0 && <button type="button" onClick={() => { setErrs({}); setStep(step - 1); }} className="h-11 rounded-lg border border-slate-300 px-5 text-[14.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-50">{t.back}</button>}
            <button type="button" onClick={next} disabled={sending} className="h-11 flex-1 rounded-lg text-[15px] font-semibold text-white shadow-sm transition-all hover:brightness-95 active:scale-[0.99] disabled:opacity-60" style={{ background: accent }}>
              {!last ? t.next : sending ? t.sending : t.send}
            </button>
          </div>
        )}
        {!whiteLabel && <p className="pt-2 text-center text-[11.5px] text-slate-400">{t.powered} <a href="https://brightproapp.com" target="_blank" rel="noreferrer" className="font-semibold text-slate-600">BrightPro</a></p>}
      </div>
    </div>
  );

  if (embed) return <main className="p-2">{card}</main>;
  // Ventana sobre fondo gris (lo de atrás se ve apagado: ahí es donde está trabajando el cliente)
  return (
    <main className="fixed inset-0 flex items-center justify-center bg-[#5b6472] sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      {card}
    </main>
  );
}

// Calendario del mes completo: los días que ya pasaron o que no se pueden reservar salen en gris.
// No muestra la agenda de la empresa, solo qué días tienen horario libre.
function MonthCalendar({ days, today, value, accent, lang, onPick }: {
  days: { day: string; slots: Slot[] }[]; today: string; value: string; accent: string; lang: Lang; onPick: (d: string) => void;
}) {
  const open = useMemo(() => new Set(days.map((d) => d.day)), [days]);
  const first = (days[0]?.day ?? today).slice(0, 7), lastM = (days[days.length - 1]?.day ?? today).slice(0, 7);
  const [ym, setYm] = useState((value || days[0]?.day || today).slice(0, 7));
  const [y, m] = ym.split("-").map(Number);
  const tag = lang === "es" ? "es-US" : "en-US";
  const raw = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(tag, { month: "long", year: "numeric", timeZone: "UTC" });
  const title = raw.charAt(0).toUpperCase() + raw.slice(1);
  const heads = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 1, 1 + i)).toLocaleDateString(tag, { weekday: "short", timeZone: "UTC" }).replace(".", "").slice(0, 3)); // 1 feb 2026 = domingo
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setYm(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`); };
  const [prevL, nextL] = TX[lang].months.split("|");
  const arrow = "flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-25 disabled:hover:bg-transparent";
  return (
    <div className="rounded-xl border border-slate-200 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <p className="pl-1.5 text-[14px] font-semibold text-[#0b1f3a]">{title}</p>
        <div className="flex">
          <button type="button" onClick={() => shift(-1)} disabled={ym <= first} aria-label={prevL} className={arrow}><svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5 7 10l5 5" /></svg></button>
          <button type="button" onClick={() => shift(1)} disabled={ym >= lastM} aria-label={nextL} className={arrow}><svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="m8 5 5 5-5 5" /></svg></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {heads.map((h, i) => <span key={i} className="pb-1 text-[11px] font-semibold uppercase text-slate-400">{h}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = `${ym}-${String(i + 1).padStart(2, "0")}`;
          const can = open.has(d), on = d === value;
          return (
            <button key={d} type="button" disabled={!can} onClick={() => onPick(d)} aria-pressed={on}
              className={`relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-[13.5px] transition-all ${can ? "font-semibold hover:ring-2 active:scale-90" : "cursor-not-allowed text-slate-300"}`}
              style={on ? { background: accent, color: "#fff" } : can ? { background: tint(accent, 0.1), color: "#0b1f3a", ["--tw-ring-color" as string]: tint(accent, 0.35) } : undefined}>
              {i + 1}
              {d === today && !on && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-slate-400" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Dirección con el autocompletar de Google (si la empresa lo tiene encendido); si no, se escribe a mano
function AddressInput({ companySlug, formSlug, value, onChange, cls, ring, t }: {
  companySlug: string; formSlug: string; value: Addr; onChange: (a: Addr) => void; cls: string; ring: React.CSSProperties; t: T;
}) {
  const [q, setQ] = useState(value.street);
  const [list, setList] = useState<Sug[]>([]);
  const [off, setOff] = useState(false);
  const session = useRef(sess());
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const call = (b: Record<string, unknown>) => fetch("/api/book/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company: companySlug, form: formSlug, session: session.current, ...b }) }).then((r) => r.json()).catch(() => ({ off: true }));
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
    <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
      <Combobox value={null as Sug | null} onChange={pick}>
        <div className="relative">
          <ComboboxInput value={q} onChange={(e) => type(e.target.value)} autoComplete="street-address" placeholder={t.streetPh} className={cls} style={ring} />
          {list.length > 0 && (
            <ComboboxOptions static className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_12px_32px_rgba(15,40,60,0.14)]">
              {list.map((s) => (
                <ComboboxOption key={s.id} value={s} className="cursor-pointer px-3.5 py-2.5 data-[focus]:bg-slate-50">
                  <span className="block text-[14px] font-medium text-[#0b1f3a]">{s.main}</span><span className="block text-[12.5px] text-slate-500">{s.secondary}</span>
                </ComboboxOption>
              ))}
            </ComboboxOptions>
          )}
        </div>
      </Combobox>
      <input value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value.slice(0, 30) })} placeholder={t.unit} className={`${cls} border-slate-300`} style={ring} />
      {value.city && <p className="col-span-2 -mt-0.5 truncate text-[12.5px] text-slate-500">{[value.city, value.state, value.zip].filter(Boolean).join(", ")}</p>}
    </div>
  );
}

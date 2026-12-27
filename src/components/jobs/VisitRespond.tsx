"use client";

import { useState } from "react";
import type { Lang } from "@/lib/customer-notice-text";
import type { Slot } from "@/lib/booking";

// Paso 11.2 · Día y hora en la zona de la compañía, en el idioma del cliente
const tag = (l: Lang) => (l === "es" ? "es-US" : "en-US");
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
// Fecha corta y sencilla: 12/7/2026
const shortDay = (day: string) => { const [y, m, d] = day.split("-").map(Number); return `${m}/${d}/${y}`; };
const shortOf = (iso: string, tz: string) => shortDay(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)));
const timeOf = (iso: string, tz: string, l: Lang) => new Date(iso).toLocaleTimeString(tag(l), { timeZone: tz, hour: "numeric", minute: "2-digit" });

// Paso 5.8 · Lo que ve el cliente al abrir el enlace del recordatorio (teléfono primero, sin cuenta)
const T = {
  en: {
    lead: (n: string, c: string) => `${n ? `Hi ${n}, please` : "Please"} confirm your appointment with ${c}.`, title: "Your appointment", when: "When", between: "Arriving between", at: "Arriving at", service: "Service", address: "Address", ref: "Reference",
    confirm: "Confirm appointment", change: "Change the date", ask: "What day or time works better for you?", ph: "Example: Thursday after 2 PM", send: "Send request", back: "Back",
    pick: "Pick the day and time that work best for you.", current: "Current", wd: ["S", "M", "T", "W", "T", "F", "S"], pickDay: "Day", pickTime: "Time", noteOpt: "Note (optional)", notePh: "Anything we should know?", sendDate: "Request this date",
    noFit: "None of these times work for me", seeCal: "See the calendar", gone: "That time is no longer available. Please pick another one.", windowNote: (m: number) => `We arrive within a ${m >= 60 ? `${m / 60}-hour` : `${m}-minute`} window from the time you pick.`,
    wantTitle: "We got your new date", wantText: (c: string, w: string) => `You asked for ${w.replace(/\.$/, "")}. ${c} will confirm it soon. Your current appointment stays as it is until then.`, pickAgain: "Pick another date",
    okTitle: "Your appointment is confirmed", okText: (c: string) => `Thank you. ${c} will see you then.`, needChange: "Need another time?",
    chTitle: "We got your request", chText: (c: string) => `${c} will contact you to set a new time. Your appointment stays as it is until then.`, keep: "Keep my appointment as it is",
    cancelled: "This appointment was cancelled", closed: "This appointment can't be changed here anymore", call: (c: string, p: string | null) => `Please contact ${c}${p ? ` at ${p}` : ""}.`,
    error: "Something went wrong. Please try again.", powered: "Sent with BrightPro",
  },
  es: {
    lead: (n: string, c: string) => `${n ? `Hola ${n}, por favor` : "Por favor"} confirme su cita con ${c}.`, title: "Su cita", when: "Cuándo", between: "Llegada entre", at: "Llegada", service: "Servicio", address: "Dirección", ref: "Referencia",
    confirm: "Confirmar cita", change: "Cambiar fecha", ask: "¿Qué día u hora le queda mejor?", ph: "Ejemplo: jueves después de las 2 PM", send: "Enviar solicitud", back: "Volver",
    pick: "Escoja el día y la hora que mejor le queden.", current: "Cita actual", wd: ["D", "L", "M", "M", "J", "V", "S"], pickDay: "Día", pickTime: "Hora", noteOpt: "Nota (opcional)", notePh: "¿Algo que debamos saber?", sendDate: "Pedir esta fecha",
    noFit: "Ninguna de estas horas me sirve", seeCal: "Ver el calendario", gone: "Esa hora ya no está disponible. Por favor escoja otra.", windowNote: (m: number) => `Llegamos dentro de una ventana de ${m >= 60 ? `${m / 60} ${m === 60 ? "hora" : "horas"}` : `${m} minutos`} a partir de la hora que escoja.`,
    wantTitle: "Recibimos su nueva fecha", wantText: (c: string, w: string) => `Usted pidió ${w.replace(/\.$/, "")}. ${c} se la confirmará pronto. Su cita actual sigue igual hasta entonces.`, pickAgain: "Escoger otra fecha",
    okTitle: "Su cita está confirmada", okText: (c: string) => `Gracias. El equipo de ${c} le espera ese día.`, needChange: "¿Necesita otro horario?",
    chTitle: "Recibimos su solicitud", chText: (c: string) => `${c} se comunicará con usted para acordar el nuevo horario. Su cita sigue igual hasta entonces.`, keep: "Dejar mi cita como está",
    cancelled: "Esta cita fue cancelada", closed: "Esta cita ya no se puede cambiar desde aquí", call: (c: string, p: string | null) => `Por favor comuníquese con ${c}${p ? ` al ${p}` : ""}.`,
    error: "Algo salió mal. Inténtelo de nuevo.", powered: "Enviado con BrightPro",
  },
};

function Art({ kind }: { kind: "calendar" | "ok" | "change" | "off" }) {
  const tone = kind === "ok" ? ["#e7f6f1", "#0f766e"] : kind === "change" ? ["#fff4e6", "#c2410c"] : kind === "off" ? ["#f1f5f9", "#64748b"] : ["#e9f7f4", "#0f766e"];
  return (
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl" style={{ background: tone[0], color: tone[1] }}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="7" width="22" height="20" rx="4" fill="#fff" /><path d="M5 13h22M11 4v6M21 4v6" />
        {kind === "ok" && <path d="m11.5 20 3.2 3.2 6-6.4" />}
        {kind === "change" && <path d="M12 21.5h8m0 0-2.6-2.6M20 21.5l-2.6 2.6" />}
        {kind === "off" && <path d="m12.5 17.5 7 7m0-7-7 7" />}
        {kind === "calendar" && <><circle cx="11.5" cy="18.5" r="1" fill="currentColor" /><circle cx="16" cy="18.5" r="1" fill="currentColor" /><circle cx="20.5" cy="18.5" r="1" fill="currentColor" /><circle cx="11.5" cy="22.5" r="1" fill="currentColor" /></>}
      </svg>
    </span>
  );
}

// Paso 11.2 · Calendario del mes, compacto: días como circulitos; solo los días con horario libre se pueden tocar
function MonthCal({ month, setMonth, days, value, lang, wd, onPick }: { month: string; setMonth: (m: string) => void; days: string[]; value: string; lang: Lang; wd: string[]; onPick: (d: string) => void }) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)), total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(first.getUTCDay()).fill(null), ...Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const months = Array.from(new Set(days.map((d) => d.slice(0, 7))));
  const at = months.indexOf(month);
  const shift = (n: number) => { const next = months[at + n]; if (next) setMonth(next); };
  const title = cap(first.toLocaleDateString(lang === "es" ? "es-US" : "en-US", { timeZone: "UTC", month: "long", year: "numeric" }));
  const arrow = "flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-25 disabled:hover:bg-transparent";
  return (
    <div className="rounded-2xl border border-slate-200 px-2.5 pb-2 pt-2">
      <div className="mb-1 flex items-center justify-between px-1">
        <button type="button" onClick={() => shift(-1)} disabled={at <= 0} aria-label="‹" className={arrow}>‹</button>
        <span className="text-[13.5px] font-semibold text-[#0b1f3a]">{title}</span>
        <button type="button" onClick={() => shift(1)} disabled={at < 0 || at >= months.length - 1} aria-label="›" className={arrow}>›</button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400">{wd.map((w, i) => <span key={i} className="py-1">{w}</span>)}</div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const ok = days.includes(d), on = d === value;
          return (
            <span key={d} className="flex justify-center">
              <button type="button" disabled={!ok} onClick={() => onPick(d)} aria-pressed={on} aria-label={d}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] tabular-nums transition-colors ${on ? "bg-[#0f766e] font-semibold text-white" : ok ? "font-semibold text-[#0f766e] hover:bg-[#e9f7f4]" : "text-slate-300"}`}>
                {Number(d.slice(8))}
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default function VisitRespond(p: {
  token: string; lang: Lang; state: "open" | "cancelled" | "closed"; reply: "confirmed" | "reschedule" | null; startChange: boolean; startsAt: string | null;
  company: string; logoUrl: string | null; phone: string | null; customer: string; day: string; arrival: string; service: string | null; address: string; number: string; whiteLabel: boolean;
  days: { day: string; slots: Slot[] }[]; tz: string; window: number; requested: string | null;
}) {
  const t = T[p.lang];
  const [reply, setReply] = useState(p.reply);
  const [changing, setChanging] = useState(p.state === "open" && p.startChange && p.reply !== "reschedule");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState(p.state);
  // Paso 11.2: calendario (si la compañía lo tiene encendido) o solo la nota
  const [days, setDays] = useState(p.days);
  const [noteOnly, setNoteOnly] = useState(!p.days.length);
  const [day, setDay] = useState(p.days[0]?.day ?? "");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [requested, setRequested] = useState(p.requested);
  const slots = days.find((d) => d.day === day)?.slots ?? [];
  const [month, setMonth] = useState((p.days[0]?.day ?? "").slice(0, 7));

  async function send(action: "confirm" | "reschedule") {
    setBusy(action); setError("");
    const start = action === "reschedule" && !noteOnly ? slot?.start : undefined;
    const r = await fetch("/api/visit/respond", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: p.token, action, note, start }) })
      .then((x) => x.json()).catch(() => null) as { result?: string; requested?: string | null } | null;
    setBusy("");
    if (r?.result === "confirmed" || r?.result === "reschedule") {
      setReply(r.result); setChanging(false);
      const dd = start ? days.find((d) => d.slots.some((x) => x.start === start)) : null;
      setRequested(r.result === "reschedule" && start && dd ? `${shortDay(dd.day)} · ${timeOf(start, p.tz, p.lang)}` : null);
      return;
    }
    if (r?.result === "slot_gone" && slot) {
      // Ya no está libre: se quita y se pide otra
      setDays((l) => l.map((d) => ({ ...d, slots: d.slots.filter((x) => x.start !== slot.start) })).filter((d) => d.slots.length));
      setSlot(null); setError(t.gone); return;
    }
    if (r?.result === "cancelled" || r?.result === "closed") { setState(r.result); return; }
    setError(t.error);
  }

  // Al cambiar la fecha: la cita actual en corto (12/7/2026 · 9:00 AM)
  const nowShort = p.startsAt ? `${shortOf(p.startsAt, p.tz)} · ${p.arrival}` : "";
  const rows: [string, string][] = changing ? [[t.current, nowShort], [t.service, p.service ?? ""], [t.address, p.address], [t.ref, p.number]] : [[t.when, p.day ? `${p.day} · ${p.arrival.includes("–") ? t.between : t.at} ${p.lang === "es" ? p.arrival.replace(" – ", " y ") : p.arrival.replace(" – ", " and ")}` : ""], [t.service, p.service ?? ""], [t.address, p.address], [t.ref, p.number]];
  const btn = "flex h-11 w-full items-center justify-center rounded-xl text-[15px] font-semibold transition-all active:scale-[0.99] disabled:opacity-60";

  return (
    <main className="min-h-screen bg-[#f4f6f8] px-4 py-8 sm:py-14">
      <div className="mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_10px_40px_rgba(15,40,60,0.08)]">
        <div className="h-1.5 bg-[#0f766e]" />
        <div className="px-6 pb-7 pt-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.logoUrl ? <img src={p.logoUrl} alt={p.company} className="mx-auto max-h-14 max-w-[11rem] object-contain" /> : <p className="text-center text-[18px] font-bold text-[#0b1f3a]">{p.company}</p>}

          <div className="mt-6 text-center">
            <Art kind={state === "cancelled" ? "off" : state === "closed" ? "calendar" : reply === "confirmed" && !changing ? "ok" : reply === "reschedule" && !changing ? "change" : "calendar"} />
            <h1 className="mt-3 text-[18px] font-semibold tracking-tight text-[#0b1f3a]">
              {state === "cancelled" ? t.cancelled : state === "closed" ? t.closed : changing ? t.change : reply === "confirmed" ? t.okTitle : reply === "reschedule" ? (requested ? t.wantTitle : t.chTitle) : t.title}
            </h1>
            <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
              {state !== "open" ? t.call(p.company, p.phone) : changing ? (noteOnly ? t.ask : t.pick) : reply === "confirmed" ? t.okText(p.company) : reply === "reschedule" ? (requested ? t.wantText(p.company, requested) : t.chText(p.company)) : t.lead(p.customer, p.company)}
            </p>
          </div>

          <dl className="mt-5 space-y-2.5 rounded-2xl bg-[#f8fafc] px-4 py-3.5">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex gap-3 text-[13.5px]"><dt className="w-24 shrink-0 text-slate-500">{k}</dt><dd className={`min-w-0 flex-1 text-[#0b1f3a] ${state === "cancelled" && k === t.when ? "line-through" : ""}`}>{v}</dd></div>
            ))}
          </dl>

          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-[14px] text-red-700">{error}</p>}

          {state === "open" && changing && !noteOnly && (
            <div className="mt-5">
              {/* Paso 11.2 · Calendario del mes (circulitos) y abajo las horas del día elegido */}
              <MonthCal month={month} setMonth={setMonth} days={days.map((d) => d.day)} value={day} lang={p.lang} wd={t.wd}
                onPick={(d) => { setDay(d); setSlot(null); setError(""); }} />
              <p className="mb-1.5 mt-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{t.pickTime}{day ? ` · ${shortDay(day)}` : ""}</p>
              <div className="grid grid-cols-4 gap-1.5">
                {slots.map((x) => {
                  const on = slot?.start === x.start;
                  return (
                    <button key={x.start} type="button" onClick={() => { setSlot(x); setError(""); }} aria-pressed={on}
                      className={`h-8 rounded-lg border text-[12.5px] font-medium transition-colors ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-200 bg-white text-[#0b1f3a] hover:border-[#9fd8cd] hover:bg-[#f2fbf9]"}`}>
                      {timeOf(x.start, p.tz, p.lang)}
                    </button>
                  );
                })}
              </div>
              {p.window > 0 && <p className="mt-1.5 text-[12px] text-slate-500">{t.windowNote(p.window)}</p>}
              <label className="mt-3 block">
                <span className="mb-1 block text-[12.5px] font-medium text-slate-600">{t.noteOpt}</span>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder={t.notePh}
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[16px] text-slate-800 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />
              </label>
              <button type="button" disabled={!!busy || !slot} onClick={() => send("reschedule")} className={`${btn} mt-3 bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}>{busy === "reschedule" ? "…" : t.sendDate}</button>
              <button type="button" onClick={() => { setNoteOnly(true); setError(""); }} className="mt-2 w-full py-2 text-[14px] font-semibold text-[#0f766e] hover:underline">{t.noFit}</button>
              <button type="button" disabled={!!busy} onClick={() => setChanging(false)} className="w-full py-1.5 text-[14px] font-semibold text-slate-500 hover:text-[#0b1f3a]">{t.back}</button>
            </div>
          )}
          {state === "open" && changing && noteOnly && (
            <div className="mt-5">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} placeholder={t.ph} aria-label={t.ask}
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[16px] text-slate-800 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />
              <button type="button" disabled={!!busy} onClick={() => send("reschedule")} className={`${btn} mt-3 bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}>{busy === "reschedule" ? "…" : t.send}</button>
              {days.length > 0 && <button type="button" onClick={() => setNoteOnly(false)} className="mt-2 w-full py-2 text-[14px] font-semibold text-[#0f766e] hover:underline">{t.seeCal}</button>}
              <button type="button" disabled={!!busy} onClick={() => setChanging(false)} className="mt-1 w-full py-2 text-[14.5px] font-semibold text-slate-500 hover:text-[#0b1f3a]">{t.back}</button>
            </div>
          )}
          {state === "open" && !changing && !reply && (
            <div className="mt-5 space-y-2.5">
              <button type="button" disabled={!!busy} onClick={() => send("confirm")} className={`${btn} bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}>{busy === "confirm" ? "…" : t.confirm}</button>
              <button type="button" disabled={!!busy} onClick={() => setChanging(true)} className={`${btn} border border-[#b6dcd5] bg-white text-[#0f766e] hover:bg-[#e9f7f4]`}>{t.change}</button>
            </div>
          )}
          {state === "open" && !changing && reply === "confirmed" && (
            <button type="button" onClick={() => setChanging(true)} className="mt-5 w-full py-2 text-[14.5px] font-semibold text-[#0f766e] hover:underline">{t.needChange}</button>
          )}
          {state === "open" && !changing && reply === "reschedule" && (
            <div className="mt-5">
              {days.length > 0 && <button type="button" onClick={() => { setNoteOnly(false); setChanging(true); }} className="w-full py-2 text-[14.5px] font-semibold text-[#0f766e] hover:underline">{t.pickAgain}</button>}
              <button type="button" disabled={!!busy} onClick={() => send("confirm")} className="w-full py-2 text-[14.5px] font-semibold text-slate-500 hover:text-[#0b1f3a]">{t.keep}</button>
            </div>
          )}
        </div>
      </div>
      {!p.whiteLabel && <p className="mt-6 text-center text-xs text-slate-400">{t.powered}</p>}
    </main>
  );
}

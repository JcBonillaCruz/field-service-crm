"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DesignStatus, Fulfillment, Measure, Specs } from "@/lib/cabinet-shop";

// =====================================================================
// Paso C.9b · Lo que ve el cliente al abrir el enlace del diseño (teléfono o computadora).
//   Planos y fotos (tocar = verlos grandes), medidas, especificaciones, precio (si se dejó visible).
//   Abajo: "Aprobar y firmar" (nombre + firma + acepto) o "Pedir cambios" (escribe qué quiere cambiar).
// =====================================================================

export type DesignView = {
  token: string; lang: "en" | "es"; code: string; title: string; customer: string; company: string; logo: string | null;
  phone: string | null; email: string | null; address: string; fulfillment: Fulfillment; promised: string | null;
  measurements: Measure[]; specs: Specs; notes: string; price: number | null;
  status: DesignStatus; approvedName: string; approvedAt: string | null; approvedSig: string; changeNote: string;
  design: { url: string; caption: string }[]; site: { url: string; caption: string }[];
};

const TX = {
  en: {
    design: "Cabinet design", prepared: "Prepared for", address: "Job address", type: "Service", due: "Estimated date",
    ful: { install: "Build & install", delivery: "Build & deliver", pickup: "Build · customer pickup" },
    plans: "Plans & drawings", site: "Site photos", measures: "Measurements (inches)", area: "Wall / unit", w: "Width", h: "Height", d: "Depth",
    specs: "Specifications", spec: { wood: "Material / wood", door: "Door style", finish: "Finish", color: "Color", hardware: "Hardware", countertop: "Countertop" },
    notes: "Design notes", price: "Price", approve: "Approve & sign", changes: "Request changes", yourName: "Your full name", signHere: "Sign here with your finger or mouse",
    clear: "Clear", agree: "I reviewed the design, measurements and specifications and approve them to start production.", send: "Approve design", sending: "Sending…",
    changesQ: "What would you like to change?", changesPh: "e.g. Make the island 6 inches longer, white hardware instead of black…", sendChanges: "Send changes", cancel: "Cancel",
    approved: "Design approved", approvedBy: "Signed by {name}", thanks: "Thank you! We'll start building your cabinets.",
    changesSent: "Changes sent", changesSentText: "We received your comments and will send you an updated design.", yourNote: "Your comments",
    eName: "Type your full name", eSig: "Please sign", eAgree: "Check the box to approve", eNote: "Tell us what you'd like to change", eSend: "Couldn't send. Please try again.",
    questions: "Questions?", close: "Close",
  },
  es: {
    design: "Diseño de gabinetes", prepared: "Preparado para", address: "Dirección de la obra", type: "Servicio", due: "Fecha estimada",
    ful: { install: "Fabricación e instalación", delivery: "Fabricación y entrega", pickup: "Fabricación · usted recoge" },
    plans: "Planos y dibujos", site: "Fotos del lugar", measures: "Medidas (pulgadas)", area: "Pared / mueble", w: "Ancho", h: "Alto", d: "Fondo",
    specs: "Especificaciones", spec: { wood: "Material / madera", door: "Estilo de puerta", finish: "Acabado", color: "Color", hardware: "Herrajes", countertop: "Cubierta" },
    notes: "Notas del diseño", price: "Precio", approve: "Aprobar y firmar", changes: "Pedir cambios", yourName: "Su nombre completo", signHere: "Firme aquí con el dedo o el mouse",
    clear: "Borrar", agree: "Revisé el diseño, las medidas y las especificaciones y los apruebo para empezar la fabricación.", send: "Aprobar diseño", sending: "Enviando…",
    changesQ: "¿Qué le gustaría cambiar?", changesPh: "Ej. La isla 6 pulgadas más larga, jaladeras blancas en vez de negras…", sendChanges: "Enviar cambios", cancel: "Cancelar",
    approved: "Diseño aprobado", approvedBy: "Firmado por {name}", thanks: "¡Gracias! Empezaremos a fabricar sus gabinetes.",
    changesSent: "Cambios enviados", changesSentText: "Recibimos sus comentarios y le mandaremos el diseño actualizado.", yourNote: "Sus comentarios",
    eName: "Escriba su nombre completo", eSig: "Falta su firma", eAgree: "Marque la casilla para aprobar", eNote: "Escríbanos qué le gustaría cambiar", eSend: "No se pudo enviar. Intente otra vez.",
    questions: "¿Preguntas?", close: "Cerrar",
  },
};

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDay = (d: string, lang: "en" | "es") => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { month: "long", day: "numeric", year: "numeric" }); };

function Pad({ onChange, hint, clear }: { onChange: (d: string | null) => void; hint: string; clear: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const r = c.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    c.width = r.width * dpr; c.height = r.height * dpr;
    const ctx = c.getContext("2d")!; ctx.scale(dpr, dpr); ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b1f3a";
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  return (
    <div>
      <canvas ref={ref} className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
        onPointerDown={(e) => { drawing.current = true; ref.current!.setPointerCapture(e.pointerId); const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); }}
        onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); dirty.current = true; }}
        onPointerUp={() => { drawing.current = false; if (dirty.current) onChange(ref.current!.toDataURL("image/png")); }} />
      <div className="mt-1 flex items-center justify-between text-[12px] text-slate-400">
        <span>{hint}</span>
        <button type="button" className="font-bold text-[#0f766e]" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(null); }}>{clear}</button>
      </div>
    </div>
  );
}

export default function DesignApproval({ v }: { v: DesignView }) {
  const L = TX[v.lang];
  const router = useRouter();
  const [mode, setMode] = useState<"" | "sign" | "changes">("");
  const [name, setName] = useState(v.customer);
  const [sig, setSig] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<"" | "approved" | "changes">("");
  const [big, setBig] = useState<string | null>(null);
  useEffect(() => {
    if (!big) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(null); };
    document.addEventListener("keydown", k); const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [big]);

  async function send(action: "approve" | "changes") {
    if (action === "approve") {
      if (name.trim().length < 2) return setErr(L.eName);
      if (!sig) return setErr(L.eSig);
      if (!agree) return setErr(L.eAgree);
    } else if (note.trim().length < 3) return setErr(L.eNote);
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/shop/design/respond", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: v.token, action, name: name.trim(), sig, note: note.trim() }) });
      if (!res.ok) throw new Error();
      setDone(action === "approve" ? "approved" : "changes"); setMode("");
      router.refresh();
    } catch { setErr(L.eSend); }
    setBusy(false);
  }

  const approved = v.status === "approved" || done === "approved";
  const card = "rounded-2xl border border-[#e3e9ec] bg-white p-4 sm:p-6";
  const h2 = "text-[15px] font-bold text-[#0b1f3a]";
  const specRows = (Object.keys(L.spec) as (keyof Specs)[]).filter((k) => v.specs[k]);
  const Photos = ({ list }: { list: { url: string; caption: string }[] }) => (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {list.map((p, i) => (
        <button key={i} type="button" onClick={() => setBig(p.url)} className="group overflow-hidden rounded-xl border border-[#e3e9ec] bg-[#f6f9fa]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt={p.caption || L.plans} className="aspect-[4/3] w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
          {p.caption && <span className="block truncate px-2 py-1 text-left text-[11.5px] text-[#5b6b80]">{p.caption}</span>}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      {/* Encabezado: logo de la compañía */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {v.logo ? <img src={v.logo} alt={v.company} className="max-h-14 max-w-[200px] object-contain" /> : <b className="text-[20px] text-[#0b1f3a]">{v.company}</b>}
        <div className="flex gap-1 text-[12px] font-bold">
          {(["en", "es"] as const).map((l) => <a key={l} href={`?lang=${l}`} className={`rounded-lg px-2 py-1 ${v.lang === l ? "bg-white text-[#0f766e]" : "text-slate-400"}`}>{l.toUpperCase()}</a>)}
        </div>
      </div>

      <div className={`${card} mt-4`}>
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-[#94a3b8]">{L.design} · {v.code}</p>
        <h1 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#0b1f3a]">{v.title}</h1>
        <div className="mt-3 grid gap-3 text-[13.5px] sm:grid-cols-2">
          {v.customer && <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{L.prepared}</span><b className="text-[#0b1f3a]">{v.customer}</b></div>}
          {v.address && <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{L.address}</span><span className="text-[#0b1f3a]">{v.address}</span></div>}
          <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{L.type}</span><span className="text-[#0b1f3a]">{L.ful[v.fulfillment]}</span></div>
          {v.promised && <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{L.due}</span><span className="text-[#0b1f3a]">{fmtDay(v.promised, v.lang)}</span></div>}
        </div>
        {v.price != null && v.price > 0 && (
          <div className="mt-4 flex items-center justify-between rounded-xl bg-[#f6f9fa] px-4 py-3">
            <span className="text-[13px] font-semibold text-[#5b6b80]">{L.price}</span><b className="text-[20px] text-[#0b1f3a]">{money(v.price)}</b>
          </div>
        )}
      </div>

      {v.design.length > 0 && <div className={`${card} mt-3`}><h2 className={h2}>{L.plans}</h2><Photos list={v.design} /></div>}

      {(v.measurements.length > 0 || v.site.length > 0) && (
        <div className={`${card} mt-3`}>
          <h2 className={h2}>{L.measures}</h2>
          {v.measurements.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead><tr className="text-left text-[11.5px] text-[#5b6b80]"><th className="pb-2 font-semibold">{L.area}</th><th className="pb-2 text-right font-semibold">{L.w}</th><th className="pb-2 text-right font-semibold">{L.h}</th><th className="pb-2 text-right font-semibold">{L.d}</th></tr></thead>
                <tbody>
                  {v.measurements.map((m) => (
                    <tr key={m.id} className="border-t border-[#eef2f4] align-top">
                      <td className="py-2 pr-2 text-[#0b1f3a]"><b>{m.area}</b>{m.note && <span className="block text-[12px] text-[#5b6b80]">{m.note}</span>}</td>
                      <td className="py-2 text-right text-[#0b1f3a]">{m.width}</td><td className="py-2 text-right text-[#0b1f3a]">{m.height}</td><td className="py-2 text-right text-[#0b1f3a]">{m.depth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {v.site.length > 0 && <><h3 className="mt-4 text-[13px] font-bold text-[#0b1f3a]">{L.site}</h3><Photos list={v.site} /></>}
        </div>
      )}

      {(specRows.length > 0 || v.notes) && (
        <div className={`${card} mt-3`}>
          <h2 className={h2}>{L.specs}</h2>
          {specRows.length > 0 && (
            <div className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
              {specRows.map((k) => <div key={k}><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{L.spec[k]}</span><span className="text-[13.5px] text-[#0b1f3a]">{v.specs[k]}</span></div>)}
            </div>
          )}
          {v.notes && <><h3 className="mt-4 text-[13px] font-bold text-[#0b1f3a]">{L.notes}</h3><p className="mt-1 whitespace-pre-line text-[13.5px] text-[#0b1f3a]">{v.notes}</p></>}
        </div>
      )}

      {/* Aprobación */}
      <div className={`${card} mt-3`}>
        {approved ? (
          <div>
            <p className="flex items-center gap-2 text-[16px] font-extrabold text-[#047857]">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12l3 3 5-6" /></svg>{L.approved}</p>
            <p className="mt-1 text-[13.5px] text-[#5b6b80]">{L.approvedBy.replace("{name}", v.approvedName || name)}{v.approvedAt ? ` · ${new Date(v.approvedAt).toLocaleDateString(v.lang === "es" ? "es-US" : "en-US", { month: "long", day: "numeric", year: "numeric" })}` : ""}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {(v.approvedSig || sig) && <img src={v.approvedSig || sig || ""} alt="" className="mt-3 h-20 w-auto rounded-lg border border-[#e3e9ec] bg-white p-1" />}
            {done === "approved" && <p className="mt-3 text-[13.5px] font-semibold text-[#0b1f3a]">{L.thanks}</p>}
          </div>
        ) : done === "changes" ? (
          <div><p className="text-[16px] font-extrabold text-[#c2410c]">{L.changesSent}</p><p className="mt-1 text-[13.5px] text-[#5b6b80]">{L.changesSentText}</p></div>
        ) : (
          <>
            {v.status === "changes" && v.changeNote && !mode && (
              <div className="mb-3 rounded-xl border border-[#fed7aa] bg-[#fff7ed] px-3 py-2.5 text-[13px] text-[#9a3412]"><b>{L.yourNote}:</b> {v.changeNote}</div>
            )}
            {!mode && (
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => { setMode("sign"); setErr(""); }} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#0f766e] text-[15px] font-bold text-white transition-colors hover:bg-[#0c5f59]">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21c3-1 5-4 7-4s1 3 3 3 3-2 5-2M14.5 4.5l5 5L9 20H4v-5z" /></svg>{L.approve}</button>
                <button type="button" onClick={() => { setMode("changes"); setErr(""); }} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#d5dee3] bg-white text-[15px] font-bold text-[#0b1f3a] transition-colors hover:border-[#14a39a] hover:bg-[#e9f7f4]">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>{L.changes}</button>
              </div>
            )}
            {mode === "sign" && (
              <div>
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#5b6b80]">{L.yourName}</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} className="h-11 w-full rounded-lg border border-slate-200 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15" /></label>
                <div className="mt-3"><Pad onChange={setSig} hint={L.signHere} clear={L.clear} /></div>
                <button type="button" onClick={() => setAgree(!agree)} className="mt-3 flex items-start gap-2.5 text-left text-[13px] text-[#0b1f3a]">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 border-[#0f766e]" style={{ background: agree ? "#0f766e" : "#fff" }}>
                    {agree && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                  </span>{L.agree}
                </button>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setMode("")} className="h-11 rounded-xl border border-[#d5dee3] px-4 text-[14px] font-bold text-[#0b1f3a]">{L.cancel}</button>
                  <button type="button" disabled={busy} onClick={() => send("approve")} className="h-11 rounded-xl bg-[#0f766e] px-5 text-[14px] font-bold text-white disabled:opacity-60">{busy ? L.sending : L.send}</button>
                </div>
              </div>
            )}
            {mode === "changes" && (
              <div>
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#5b6b80]">{L.changesQ}</span>
                  <textarea rows={4} value={note} placeholder={L.changesPh} onChange={(e) => setNote(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15" /></label>
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" onClick={() => setMode("")} className="h-11 rounded-xl border border-[#d5dee3] px-4 text-[14px] font-bold text-[#0b1f3a]">{L.cancel}</button>
                  <button type="button" disabled={busy} onClick={() => send("changes")} className="h-11 rounded-xl bg-[#0f766e] px-5 text-[14px] font-bold text-white disabled:opacity-60">{busy ? L.sending : L.sendChanges}</button>
                </div>
              </div>
            )}
            {err && <p className="mt-3 text-[13px] font-semibold text-[#be123c]">{err}</p>}
          </>
        )}
      </div>

      {(v.phone || v.email) && (
        <p className="mt-4 text-center text-[13px] text-[#5b6b80]">{L.questions} {v.company}
          {v.phone && <> · <a href={`tel:${v.phone}`} className="font-bold text-[#0f766e]">{v.phone}</a></>}
          {v.email && <> · <a href={`mailto:${v.email}`} className="font-bold text-[#0f766e]">{v.email}</a></>}</p>
      )}

      {big && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f3a]/85 p-4" onClick={() => setBig(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={big} alt="" className="max-h-full max-w-full rounded-xl object-contain" />
          <button type="button" aria-label={L.close} className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#0b1f3a]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </div>
      )}
    </div>
  );
}

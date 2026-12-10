"use client";

import { askConfirm } from "@/lib/confirm";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal, btnGhost, btnPrimary } from "@/components/sales/SalesBits";
import { DocLang, docTx } from "@/lib/doc-lang";

// Panel para firmar con el dedo o el mouse
function SignaturePad({ onChange, lang }: { onChange: (dataUrl: string | null) => void; lang: DocLang }) {
  const L = docTx(lang).share;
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
        <span>{L.signHere}</span>
        <button type="button" className="font-medium text-[#2563eb]" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(null); }}>{L.clear}</button>
      </div>
    </div>
  );
}

// Botones del enlace público: PDF, imprimir y aceptar con firma o rechazar (Paso 6.2d: en el idioma del cliente)
// Paso C.5: orden de cambio con opciones A/B/C → el cliente escoge una al firmar
export type ShareOption = { id: string; letter: string; title: string; desc: string; price: number; on: boolean };
export default function ShareActions({ token, canRespond, defaultName, lang = "en", options = [] }: { token: string; canRespond: boolean; defaultName: string; lang?: DocLang; options?: ShareOption[] }) {
  const L = docTx(lang).share;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [sign, setSign] = useState(false);
  const [name, setName] = useState(defaultName);
  const [sig, setSig] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [opt, setOpt] = useState<string | null>(options.find((o) => o.on)?.id ?? options[0]?.id ?? null);
  const fmt = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  async function respond(accept: boolean) {
    if (!accept && !(await askConfirm({ title: L.declineQ, confirmLabel: L.decline, cancelLabel: L.cancel, tone: "danger" }))) return;
    if (accept) {
      if (name.trim().length < 2) return setError(L.eName);
      if (!sig) return setError(L.eSig);
      if (!agree) return setError(L.eAgree);
    }
    setBusy(true); setError("");
    if (accept && options.length && opt) {
      const c = await fetch("/api/share/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, option: opt }) });
      const r = (await c.json().catch(() => ({}))).result;
      if (r !== "ok") { setBusy(false); return setError(L.locked); }
    }
    const res = await fetch("/api/share/respond", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, accept, sig: accept ? sig : null, signer: accept ? name.trim() : null }) });
    const data = (await res.json().catch(() => ({}))).result;
    setBusy(false);
    if (data === "signature_required") return setError(L.eBoth);
    setSign(false);
    setMsg(data === "accepted" ? L.accepted : data === "declined" ? L.declined : L.locked);
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {canRespond && !msg && (
        <>
          <button type="button" disabled={busy} onClick={() => setSign(true)} className="rounded-lg bg-[#16a34a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#15803d] disabled:opacity-60">{L.accept}</button>
          <button type="button" disabled={busy} onClick={() => respond(false)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60">{L.decline}</button>
        </>
      )}
      {msg && <span className="text-sm font-medium text-[#0f766e]">{msg}</span>}
      {/* Paso 10e: botones cortos para que quepan en una sola fila en el celular */}
      <a href={`/share/${token}/pdf?lang=${lang}`} className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 hover:bg-slate-50"><span className="sm:hidden">PDF</span><span className="hidden sm:inline">{L.pdf}</span></a>
      <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 hover:bg-slate-50">{L.print}</button>
      <Modal open={sign} onClose={() => setSign(false)} title={L.accept}
        footer={<><button type="button" onClick={() => respond(true)} disabled={busy} className={btnPrimary}>{busy ? L.saving : L.accept}</button><button type="button" onClick={() => setSign(false)} className={btnGhost}>{L.cancel}</button></>}>
        <div className="space-y-4">
          {options.length > 0 && (
            <div role="radiogroup" aria-label={lang === "es" ? "Escoja una opción" : "Choose one option"} className="space-y-2">
              <p className="text-sm font-medium text-slate-700">{lang === "es" ? "Escoja una opción" : "Choose one option"}</p>
              {options.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={opt === o.id} onClick={() => setOpt(o.id)}
                  className={`flex w-full items-start gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition ${opt === o.id ? "border-[#14a39a] bg-[#f3fbf8]" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                  <span className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${opt === o.id ? "border-[#0f766e] bg-[#0f766e] shadow-[inset_0_0_0_3px_#fff]" : "border-slate-300"}`} />
                  <span className="min-w-0 flex-1"><b className="block text-[14px] text-[#0b1f3a]">{o.letter} · {o.title}</b>{o.desc && <span className="block text-[12.5px] text-slate-500">{o.desc}</span>}</span>
                  <b className="shrink-0 text-[14px] tabular-nums text-[#0b1f3a]">{fmt(o.price)}</b>
                </button>
              ))}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{L.fullName}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-[15px] focus:border-[#0f766e] focus:bg-white focus:outline-none" />
          </div>
          <SignaturePad onChange={setSig} lang={lang} />
          <label className="flex cursor-pointer items-start gap-2.5 text-[14px] text-slate-600">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 accent-[#16a34a]" />
            {L.agree}
          </label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </div>
      </Modal>
    </div>
  );
}

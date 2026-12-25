"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Field, Plate, plateMade, readPlate, readSignature, readTasks } from "@/lib/job-forms";
import { HEATER_BRANDS, heaterMadeFromSerial } from "@/lib/heater-serial";
import { scanNameplate } from "@/lib/nameplate-scan-client";
import { removeJobFiles, signJobFiles, uploadJobFile } from "@/lib/job-storage";
import { MadeField } from "@/components/jobs/forms/TradeFields";

// =====================================================================
// Paso M.1b · Piezas de los formularios personalizables: lista de tareas, marca y serie, y firma del cliente
// =====================================================================
export function TasksField({ f, value, onChange, readOnly, miss }: { f: Field; value: unknown; onChange: (v: string) => void; readOnly: boolean; miss: boolean }) {
  const done = readTasks(value);
  return (
    <div className={`divide-y divide-slate-100 rounded-xl border bg-white px-3.5 ${miss ? "border-[#f59e0b]" : "border-slate-200"}`}>
      {(f.options ?? []).map((o) => {
        const on = done.includes(o.value);
        return (
          <button key={o.value} type="button" role="checkbox" aria-checked={on} disabled={readOnly}
            onClick={() => { const next = on ? done.filter((x) => x !== o.value) : [...done, o.value]; onChange(next.length ? JSON.stringify(next) : ""); }}
            className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left">
            <span className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[#15803d] bg-[#15803d] text-white" : miss ? "border-[#f59e0b]" : "border-slate-300"}`}>
              {on && <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7" /></svg>}
            </span>
            <span className="min-w-0 flex-1 text-[15px] font-medium text-[#0b1f3a]">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const inp = "w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white";
export function PlateField({ f, value, onChange, readOnly, bad }: { f: Field; value: unknown; onChange: (v: string) => void; readOnly: boolean; bad?: string }) {
  const t = useTranslations("tradeForms");
  const tf = useTranslations("customForms");
  const p = readPlate(value);
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (x: Partial<Plate>) => { const n = { ...p, ...x }; onChange(Object.values(n).some(Boolean) ? JSON.stringify(n) : ""); };
  const auto = heaterMadeFromSerial(p.brand ?? null, p.serial ?? null), made = plateMade(p);
  async function scan(file: File | undefined) {
    if (!file) return;
    setBusy(true); setErr("");
    const r = await scanNameplate(file);
    setBusy(false);
    if (!r.ok) return setErr(t("scanFailed"));
    const raw = String(r.scan.brand ?? ""), known = HEATER_BRANDS.find((b) => b.value.toLowerCase() === raw.toLowerCase())?.value ?? raw;
    const m = heaterMadeFromSerial(known, r.scan.serial ?? "");
    set({ brand: known || p.brand, model: r.scan.model ?? p.model, serial: r.scan.serial ?? p.serial, year: m ? "" : r.scan.mfgYear ? String(r.scan.mfgYear) : p.year, month: "" });
  }
  return (
    <div className="space-y-2.5">
      {!readOnly && (
        <button type="button" onClick={() => pick.current?.click()} disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 text-[14px] font-semibold text-[#0b1f3a] hover:border-[#0b1f3a] disabled:opacity-60">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9v6M12 9v6M16 9v6" /></svg>
          {busy ? t("reading") : t("scanLabel")}
        </button>
      )}
      <input ref={pick} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { scan(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="grid gap-2.5 sm:grid-cols-3">
        {(["brand", "model", "serial"] as const).map((k) => (
          <label key={k} className="block"><span className="mb-1 block text-[12px] font-medium text-slate-500">{tf(k)}</span>
            <input value={p[k] ?? ""} disabled={readOnly} maxLength={60} onChange={(e) => set({ [k]: e.target.value })} className={inp} /></label>
        ))}
      </div>
      <MadeField made={made} fromSerial={Boolean(auto && made && auto.year === made.year)} year={p.year ?? ""} month={p.month ?? ""} onChange={(y, m) => set({ year: y, month: m })}
        maxAge={typeof f.max === "number" ? f.max : null} bad={bad} readOnly={readOnly} />
      {err && <p role="alert" className="rounded-lg bg-[#fff1f2] px-3 py-2 text-[12.5px] font-medium text-[#be123c]">{err}</p>}
    </div>
  );
}

export function SignatureField({ value, onChange, jobId, companyId, readOnly, miss }: { value: unknown; onChange: (v: string) => void; jobId: string; companyId: string; readOnly: boolean; miss?: boolean }) {
  const t = useTranslations("customForms");
  const tt = useTranslations("tradeForms");
  const s = readSignature(value);
  const pad = useRef<HTMLCanvasElement>(null), last = useRef<{ x: number; y: number } | null>(null);
  const [ink, setInk] = useState(false), [name, setName] = useState(s?.n ?? ""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const at = (e: React.PointerEvent) => { const c = pad.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }; };
  const move = (e: React.PointerEvent) => {
    const g = pad.current?.getContext("2d"); if (!g || !last.current) return;
    const p = at(e); g.strokeStyle = "#0b1f3a"; g.lineWidth = 5; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.moveTo(last.current.x, last.current.y); g.lineTo(p.x, p.y); g.stroke(); last.current = p; setInk(true);
  };
  const clear = () => { const c = pad.current; c?.getContext("2d")?.clearRect(0, 0, c.width, c.height); setInk(false); };
  async function save() {
    const c = pad.current; if (!c || !ink) return;
    setBusy(true); setErr("");
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
    const up = blob ? await uploadJobFile({ companyId, jobId, body: blob, ext: "png", mime: "image/png" }) : { error: "" };
    setBusy(false);
    if ("error" in up) return setErr(tt("uploadFailed", { why: up.error }));
    onChange(JSON.stringify({ p: up.path, n: name.trim() }));
  }
  if (s) return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <SignatureView value={value} jobId={jobId} />
      {!readOnly && <button type="button" onClick={() => { removeJobFiles(jobId, [s.p]).catch(() => undefined); onChange(""); setInk(false); }} className="mt-2 rounded-lg px-2 py-1 text-[13px] font-semibold text-slate-600 hover:bg-slate-100">{t("signAgain")}</button>}
    </div>
  );
  if (readOnly) return <p className="text-[13px] text-slate-500">{t("noSignature")}</p>;
  return (
    <div className={`rounded-xl border bg-white p-3 ${miss ? "border-[#f59e0b]" : "border-slate-200"}`}>
      <div className="relative">
        <canvas ref={pad} width={900} height={330} aria-label={t("signHere")} className="h-[150px] w-full touch-none rounded-lg border border-dashed border-slate-300 bg-slate-50"
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); last.current = at(e); }} onPointerMove={move} onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }} />
        {!ink && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14px] text-slate-500">{t("signHere")}</span>}
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t("signName")} aria-label={t("signName")} className={`${inp} mt-2.5`} />
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={clear} disabled={!ink || busy} className="h-10 rounded-xl border border-slate-200 px-4 text-[13.5px] font-semibold text-slate-700 disabled:opacity-50">{t("clear")}</button>
        <button type="button" onClick={save} disabled={!ink || busy} className="h-10 flex-1 rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-50">{busy ? tt("uploading") : t("saveSign")}</button>
      </div>
      {err && <p role="alert" className="mt-2 rounded-lg bg-[#fff1f2] px-3 py-2 text-[12.5px] font-medium text-[#be123c]">{err}</p>}
    </div>
  );
}
export function SignatureView({ value, jobId }: { value: unknown; jobId: string }) {
  const s = readSignature(value);
  const [url, setUrl] = useState("");
  useEffect(() => { if (s?.p) signJobFiles(jobId, [s.p]).then((u) => setUrl(u[s.p] ?? "")); }, [s?.p, jobId]);
  if (!s) return null;
  return (
    <div>
      {url ? <img src={url} alt="" className="h-24 max-w-full object-contain" /> : <span className="block h-24 w-48 animate-pulse rounded-lg bg-slate-100" />}
      {s.n && <p className="mt-1 text-[13px] font-semibold text-[#0b1f3a]">{s.n}</p>}
    </div>
  );
}

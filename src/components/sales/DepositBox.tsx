"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/customers/ui";

// Paso C.0: anticipo para empezar (cotización normal de todos los módulos menos limpieza).
// Se escoge en cada cotización: Sin anticipo / 25% / 50% / Otro, en % o en $,
// con las dos notas que salen en el PDF (qué cubre el anticipo y qué cubre el pago final).
// Paso C.0j: compact = versión más chica que va arriba a la derecha del formulario (computadora).
// "Otro": escribes la cantidad, le das Guardar (o Enter) y queda como un chip más (ej. "70%" o "$500"); tocarlo lo vuelve a editar.
export default function DepositBox({ kind, value, onKind, onValue, deposit, rest, depNote, onDepNote, finalNote, onFinalNote, money, compact = false, bar = false }: {
  kind: "percent" | "flat"; value: string; onKind: (k: "percent" | "flat") => void; onValue: (v: string) => void;
  deposit: number; rest: number; depNote: string; onDepNote: (v: string) => void; finalNote: string; onFinalNote: (v: string) => void;
  money: (n: number) => string; compact?: boolean; bar?: boolean;
}) {
  const t = useTranslations("docForm");
  const v = Number(value) || 0;
  const [other, setOther] = useState(() => v > 0 && !(kind === "percent" && (v === 25 || v === 50)));
  const [editing, setEditing] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const on = v <= 0 && !other ? "none" : other || kind === "flat" ? "other" : v === 25 ? "25" : v === 50 ? "50" : "other";

  const pick = (c: "none" | "25" | "50" | "other") => {
    if (c === "other") { setOther(true); setEditing(true); if (v <= 0) onValue(""); return; }
    setOther(false); setEditing(false);
    if (c === "none") return onValue("");
    onKind("percent"); onValue(c);
  };
  const setKind = (k: "percent" | "flat") => { if (k === kind) return; onKind(k); setOther(true); setEditing(true); onValue(""); };
  const saveOther = () => { if (v > 0) setEditing(false); };
  const otherLabel = on === "other" && !editing && v > 0 ? (kind === "flat" ? money(v) : `${+v.toFixed(2)}%`) : t("depOther");

  const chip = (c: "none" | "25" | "50" | "other", label: string) => (
    <button type="button" onClick={() => pick(c)} aria-pressed={on === c}
      className={`rounded-[10px] border px-[13px] py-[7px] text-[13px] font-bold transition-colors ${on === c ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dee3] bg-white text-[#3b4c63] hover:border-[#14a39a] hover:bg-[#e9f7f4]"}`}>{label}</button>
  );

  // Las opciones (% / $ · Sin anticipo · 25% · 50% · Otro)
  const options = (
    <>
        <span className="inline-flex overflow-hidden rounded-[10px] border border-[#d5dee3] text-[13px] font-bold" role="group" aria-label={t("depositType")}>
          <button type="button" onClick={() => setKind("percent")} aria-pressed={kind === "percent"} className={`px-3 py-[7px] ${kind === "percent" ? "bg-[#e9f7f4] text-[#0f766e]" : "bg-white text-[#5b6b80]"}`}>%</button>
          <button type="button" onClick={() => setKind("flat")} aria-pressed={kind === "flat"} className={`px-3 py-[7px] ${kind === "flat" ? "bg-[#e9f7f4] text-[#0f766e]" : "bg-white text-[#5b6b80]"}`}>$</button>
        </span>
        {chip("none", t("depNone"))}{chip("25", "25%")}{chip("50", "50%")}{on === "other" && !editing && v > 0
          ? <button type="button" onClick={() => setEditing(true)} aria-pressed title={t("depEdit")}
              className="rounded-[10px] border border-[#0f766e] bg-[#0f766e] px-[13px] py-[7px] text-[13px] font-bold text-white transition-colors hover:bg-[#0b5e57]">{otherLabel}</button>
          : chip("other", t("depOther"))}
        {on === "other" && editing && (
          <span className="flex items-center gap-1.5">
            {kind === "flat" && <span className="text-slate-500">$</span>}
            <input autoFocus inputMode="decimal" value={value} onFocus={(e) => e.currentTarget.select()} onChange={(e) => onValue(e.target.value.replace(/[^0-9.]/g, ""))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveOther(); } }}
              aria-label={t("deposit")} className={`${inputClass} !w-20 !py-[7px] text-right`} />
            {kind === "percent" && <span className="text-slate-500">%</span>}
            <button type="button" onClick={saveOther} disabled={v <= 0}
              className="rounded-[10px] border border-[#0f766e] bg-[#0f766e] px-3 py-[7px] text-[13px] font-bold text-white transition-colors hover:bg-[#0b5e57] disabled:opacity-40">{t("depSave")}</button>
          </span>
        )}
    </>
  );

  // Paso C.0l: barra de una sola línea a todo lo ancho (debajo de vendedor/asunto). Las notas se abren solo si las quieres.
  if (bar) {
    const hasNotes = Boolean(depNote.trim() || finalNote.trim());
    const notesOpen = showNotes || hasNotes;
    return (
      <div className="min-w-0 rounded-2xl border border-[#b9e3da] bg-[#f7fcfa] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="flex shrink-0 items-center gap-2 text-[14.5px] font-extrabold text-[#0b1f3a]">
            {t("depBoxTitle")}
            <span className="inline-flex items-center rounded-md bg-[#e8713a] px-[6px] py-[1px] text-[10px] font-extrabold tracking-[.04em] text-white">{t("depBoxNew")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">{options}</div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] lg:ml-auto">
            <span className="whitespace-nowrap"><span className="font-semibold text-[#047857]">{t("depAtAccept")}</span> <b className="tabular-nums text-[#0b1f3a]">{money(deposit)}</b></span>
            <span className="whitespace-nowrap"><span className="font-semibold text-slate-500">{t("depAtEnd")}</span> <b className="tabular-nums text-[#0b1f3a]">{money(rest)}</b></span>
            <button type="button" onClick={() => setShowNotes((x) => !x)} aria-expanded={notesOpen}
              className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-[#0f766e] hover:underline">
              {notesOpen ? t("depHideNotes") : hasNotes ? t("depNotesN") : t("depAddNotes")}
              <svg viewBox="0 0 20 20" className={`h-4 w-4 transition-transform duration-200 ${notesOpen ? "rotate-180" : ""}`} fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
            </button>
          </div>
        </div>
        {notesOpen && (
          <div className="mt-3 grid gap-3 border-t border-[#d6ece6] pt-3 animate-[bp-fade_0.2s_ease-out] sm:grid-cols-2">
            <div>
              <label className="mb-[5px] block text-[13px] font-bold text-slate-700">{t("depCovers")}</label>
              <input value={depNote} onChange={(e) => onDepNote(e.target.value)} placeholder={t("depCoversPh")} className={`${inputClass} text-[13.5px]`} />
            </div>
            <div>
              <label className="mb-[5px] block text-[13px] font-bold text-slate-700">{t("finalCovers")}</label>
              <input value={finalNote} onChange={(e) => onFinalNote(e.target.value)} placeholder={t("finalCoversPh")} className={`${inputClass} text-[13.5px]`} />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`min-w-0 rounded-2xl border-2 border-[#14a39a] bg-white ${compact ? "p-4" : "p-[18px]"}`}>
      <div className="flex items-center gap-[11px]">
        <div className="min-w-0">
          <div className={`${compact ? "text-[15px]" : "text-[16px]"} font-extrabold text-[#0b1f3a]`}>{t("depBoxTitle")} <span className="ml-1 inline-flex items-center rounded-md bg-[#e8713a] px-[7px] py-[2px] align-middle text-[10.5px] font-extrabold tracking-[.04em] text-white">{t("depBoxNew")}</span></div>
          {!compact && <div className="text-[12.5px] text-slate-500">{t("depBoxSub")}</div>}
        </div>
      </div>

      <div className={`${compact ? "mt-3" : "mt-3.5"} flex flex-wrap items-center gap-2`}>
{options}
      </div>

      <div className={`${compact ? "mt-3" : "mt-3.5"} grid grid-cols-2 gap-2.5`}>
        <div className={`rounded-xl bg-[#ecfdf5] ${compact ? "px-3 py-2" : "p-3"}`}><div className={`${compact ? "text-[11px]" : "text-[12px]"} font-bold uppercase text-[#047857]`}>{t("depAtAccept")}</div><div className={`mt-0.5 ${compact ? "text-[17px]" : "text-[20px]"} font-extrabold tabular-nums text-[#0b1f3a]`}>{money(deposit)}</div></div>
        <div className={`rounded-xl bg-[#f7f9fa] ${compact ? "px-3 py-2" : "p-3"}`}><div className={`${compact ? "text-[11px]" : "text-[12px]"} font-bold uppercase text-slate-500`}>{t("depAtEnd")}</div><div className={`mt-0.5 ${compact ? "text-[17px]" : "text-[20px]"} font-extrabold tabular-nums text-[#0b1f3a]`}>{money(rest)}</div></div>
      </div>

      <div className="mt-3.5">
        <label className="mb-[5px] block text-[13px] font-bold text-slate-700">{t("depCovers")}</label>
        <textarea rows={2} value={depNote} onChange={(e) => onDepNote(e.target.value)} placeholder={t("depCoversPh")} className={`${inputClass} text-[13.5px] leading-[1.45]`} />
      </div>
      <div className="mt-2.5">
        <label className="mb-[5px] block text-[13px] font-bold text-slate-700">{t("finalCovers")}</label>
        <textarea rows={2} value={finalNote} onChange={(e) => onFinalNote(e.target.value)} placeholder={t("finalCoversPh")} className={`${inputClass} text-[13.5px] leading-[1.45]`} />
      </div>

      {!compact && <div className="mt-3 flex flex-col gap-[5px] text-[12.5px] text-slate-700">
        <span><b className="text-[#059669]">✓</b> {t("depCheck1")}</span>
        <span><b className="text-[#059669]">✓</b> {t("depCheck2")}</span>
        <span><b className="text-[#059669]">✓</b> {t("depCheck3")}</span>
      </div>}
    </div>
  );
}

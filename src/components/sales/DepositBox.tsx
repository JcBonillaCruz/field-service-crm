"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/customers/ui";

// Paso C.0: anticipo para empezar (cotización normal de todos los módulos menos limpieza).
// Se escoge en cada cotización: Sin anticipo / 25% / 50% / Otro, en % o en $,
// con las dos notas que salen en el PDF (qué cubre el anticipo y qué cubre el pago final).
export default function DepositBox({ kind, value, onKind, onValue, deposit, rest, depNote, onDepNote, finalNote, onFinalNote, money }: {
  kind: "percent" | "flat"; value: string; onKind: (k: "percent" | "flat") => void; onValue: (v: string) => void;
  deposit: number; rest: number; depNote: string; onDepNote: (v: string) => void; finalNote: string; onFinalNote: (v: string) => void;
  money: (n: number) => string;
}) {
  const t = useTranslations("docForm");
  const v = Number(value) || 0;
  const [other, setOther] = useState(() => v > 0 && !(kind === "percent" && (v === 25 || v === 50)));
  const on = v <= 0 && !other ? "none" : other || kind === "flat" ? "other" : v === 25 ? "25" : v === 50 ? "50" : "other";

  const pick = (c: "none" | "25" | "50" | "other") => {
    if (c === "other") { setOther(true); if (v <= 0) onValue(""); return; }
    setOther(false);
    if (c === "none") return onValue("");
    onKind("percent"); onValue(c);
  };
  const setKind = (k: "percent" | "flat") => { if (k === kind) return; onKind(k); setOther(true); onValue(""); };

  const chip = (c: "none" | "25" | "50" | "other", label: string) => (
    <button type="button" onClick={() => pick(c)} aria-pressed={on === c}
      className={`rounded-[10px] border px-[13px] py-[7px] text-[13px] font-bold transition-colors ${on === c ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dee3] bg-white text-[#3b4c63] hover:border-[#14a39a] hover:bg-[#e9f7f4]"}`}>{label}</button>
  );

  return (
    <div className="min-w-0 rounded-2xl border-2 border-[#14a39a] bg-white p-[18px]">
      <div className="flex items-center gap-[11px]">
        <span className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-xl text-white" style={{ background: "linear-gradient(135deg,#34d399,#059669)", boxShadow: "0 6px 14px rgba(5,150,105,.28)" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="13" rx="2.5" fill="currentColor" fillOpacity=".25" /><path d="M2 10h20M16 15h2" /></svg>
        </span>
        <div className="min-w-0">
          <div className="text-[16px] font-extrabold text-[#0b1f3a]">{t("depBoxTitle")} <span className="ml-1 inline-flex items-center rounded-md bg-[#e8713a] px-[7px] py-[2px] align-middle text-[10.5px] font-extrabold tracking-[.04em] text-white">{t("depBoxNew")}</span></div>
          <div className="text-[12.5px] text-slate-500">{t("depBoxSub")}</div>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex overflow-hidden rounded-[10px] border border-[#d5dee3] text-[13px] font-bold" role="group" aria-label={t("depositType")}>
          <button type="button" onClick={() => setKind("percent")} aria-pressed={kind === "percent"} className={`px-3 py-[7px] ${kind === "percent" ? "bg-[#e9f7f4] text-[#0f766e]" : "bg-white text-[#5b6b80]"}`}>%</button>
          <button type="button" onClick={() => setKind("flat")} aria-pressed={kind === "flat"} className={`px-3 py-[7px] ${kind === "flat" ? "bg-[#e9f7f4] text-[#0f766e]" : "bg-white text-[#5b6b80]"}`}>$</button>
        </span>
        {chip("none", t("depNone"))}{chip("25", "25%")}{chip("50", "50%")}{chip("other", t("depOther"))}
        {on === "other" && (
          <span className="flex items-center gap-1">
            {kind === "flat" && <span className="text-slate-500">$</span>}
            <input autoFocus inputMode="decimal" value={value} onFocus={(e) => e.currentTarget.select()} onChange={(e) => onValue(e.target.value.replace(/[^0-9.]/g, ""))}
              aria-label={t("deposit")} className={`${inputClass} !w-24 !py-[7px] text-right`} />
            {kind === "percent" && <span className="text-slate-500">%</span>}
          </span>
        )}
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-[#ecfdf5] p-3"><div className="text-[12px] font-bold uppercase text-[#047857]">{t("depAtAccept")}</div><div className="mt-0.5 text-[20px] font-extrabold tabular-nums text-[#0b1f3a]">{money(deposit)}</div></div>
        <div className="rounded-xl bg-[#f7f9fa] p-3"><div className="text-[12px] font-bold uppercase text-slate-500">{t("depAtEnd")}</div><div className="mt-0.5 text-[20px] font-extrabold tabular-nums text-[#0b1f3a]">{money(rest)}</div></div>
      </div>

      <div className="mt-3.5">
        <label className="mb-[5px] block text-[13px] font-bold text-slate-700">{t("depCovers")}</label>
        <textarea rows={2} value={depNote} onChange={(e) => onDepNote(e.target.value)} placeholder={t("depCoversPh")} className={`${inputClass} text-[13.5px] leading-[1.45]`} />
      </div>
      <div className="mt-2.5">
        <label className="mb-[5px] block text-[13px] font-bold text-slate-700">{t("finalCovers")}</label>
        <textarea rows={2} value={finalNote} onChange={(e) => onFinalNote(e.target.value)} placeholder={t("finalCoversPh")} className={`${inputClass} text-[13.5px] leading-[1.45]`} />
      </div>

      <div className="mt-3 flex flex-col gap-[5px] text-[12.5px] text-slate-700">
        <span><b className="text-[#059669]">✓</b> {t("depCheck1")}</span>
        <span><b className="text-[#059669]">✓</b> {t("depCheck2")}</span>
        <span><b className="text-[#059669]">✓</b> {t("depCheck3")}</span>
      </div>
    </div>
  );
}

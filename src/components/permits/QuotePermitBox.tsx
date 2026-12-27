"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { QuotePermit, SalesLine } from "@/lib/sales";
import { blankLine } from "@/components/sales/LineItems";
import { PermitArt } from "@/components/permits/PermitBits";

const KIND: Record<string, string> = { hvac: "mechanical", plumbing: "plumbing", electrical: "electrical" };
const NAMES = ["Permiso y trámite de la ciudad", "City permit and filing"];
const isPermitLine = (l: { name: string }) => NAMES.includes(l.name.trim());
// Al guardar: si borraron el renglón a mano ya no se guarda; si está, se guarda su precio para pasarlo al trabajo
export function permitToSave(p: QuotePermit | null, lines: SalesLine[]): QuotePermit | null {
  if (!p) return null;
  if (p.show !== "line") return { show: p.show, kind: p.kind ?? null };
  const l = lines.filter(isPermitLine);
  return l.length ? { show: "line", kind: p.kind ?? null, price: Math.round(l.reduce((a, x) => a + (Number(x.amount) || 0), 0) * 100) / 100 } : null;
}

// Paso M.0b · Cotización: lo que el cliente lee del permiso de la ciudad
export default function QuotePermitBox({ mod, value, onChange, lines, setLines }: {
  mod: string; value: QuotePermit | null; onChange: (p: QuotePermit | null) => void; lines: SalesLine[]; setLines: React.Dispatch<React.SetStateAction<SalesLine[]>>;
}) {
  const t = useTranslations("permits");
  const removed = useRef<SalesLine | null>(null); // si cambian de idea, regresa con el precio que ya tenía
  const has = lines.some(isPermitLine);
  const cur = !value || (value.show === "line" && !has) ? "hidden" : value.show;
  function pick(k: QuotePermit["show"] | "hidden") {
    if (k === cur) return;
    if (k === "line") setLines((l) => (l.some(isPermitLine) ? l : [...l.filter((x) => x.item_id || x.name.trim()), removed.current ?? { ...blankLine(l.length), name: t("lineName") }].map((x, i) => ({ ...x, position: i }))));
    else if (cur === "line") { removed.current = lines.find(isPermitLine) ?? null; setLines((l) => { const n = l.filter((x) => !isPermitLine(x)); return (n.length ? n : [blankLine()]).map((x, i) => ({ ...x, position: i })); }); }
    onChange(k === "hidden" ? null : { show: k, kind: value?.kind ?? KIND[mod] ?? "building" });
  }
  return (
    <div className="mt-4 rounded-xl border border-slate-200 px-4 py-3.5">
      <div className="flex items-center gap-2.5"><PermitArt size={32} /><div><p className="text-[14.5px] font-semibold text-[#0b1f3a]">{t("q.title")}</p><p className="text-[12.5px] text-slate-600">{t("q.hint")}</p></div></div>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t("q.title")}>
        {(["hidden", "line", "included", "not_required", "confirm"] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={cur === k} onClick={() => pick(k)} className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-left text-[13.5px] ${cur === k ? "border-[#0b1f3a] bg-[#0b1f3a] font-semibold text-white" : "border-slate-300 bg-white font-medium text-[#0b1f3a] hover:border-[#0b1f3a]"}`}>{t(`q.${k}`)}</button>)}
      </div>
    </div>
  );
}

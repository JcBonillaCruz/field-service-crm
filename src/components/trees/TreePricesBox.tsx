"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { BYS, REMOVE_TO, RISKS, TRIM_TO, TreePrices } from "@/lib/trees";
import MoneyInput from "@/components/ui/MoneyInput";
import { Radio, tCard, tH2, tPri, tSub } from "@/components/trees/TreeBits";

// Paso M.4a · Configuración de Trabajos → Precios de árboles (dueño y gerente)
const row = "flex min-h-[58px] items-center gap-3 border-t border-[#e8edf2] text-[14.5px] font-medium text-[#0b1f3a]";
export default function TreePricesBox({ companyId, prices, own, say }: { companyId: string; prices: TreePrices; own: boolean; say: (m: string, err?: boolean) => void }) {
  const t = useTranslations("trees");
  const tc = useTranslations("common");
  const [p, setP] = useState(prices);
  const [saved, setSaved] = useState(own ? JSON.stringify(prices) : "");
  const [busy, setBusy] = useState(false);
  const up = (x: Partial<TreePrices>) => setP((o) => ({ ...o, ...x }));
  const at = (k: "remove" | "trim", i: number, n: number) => setP((o) => ({ ...o, [k]: o[k].map((x, j) => (j === i ? n : x)) }));
  async function save() {
    setBusy(true);
    const { error } = await createClient().from("tree_settings").upsert({ company_id: companyId, prices: p }, { onConflict: "company_id" });
    setBusy(false);
    if (error) return say(tc("cantSave"), true);
    setSaved(JSON.stringify(p)); say(t("pricesSaved"));
  }
  const cash = (label: string, sub: string | null, value: number, on: (n: number) => void, aria = label) => (
    <div className={row}><span className="min-w-0 flex-1">{label}{sub && <span className={`block font-normal ${tSub}`}>{sub}</span>}</span><MoneyInput value={value} ariaLabel={aria} placeholder="0" left wrapClassName="w-[112px]" className="!h-[42px] !text-[15px] !font-bold" onChange={on} /></div>
  );
  const upto = (to: readonly number[], i: number) => (i === 0 ? t("upTo", { b: to[0] }) : i < to.length ? t("range", { a: to[i - 1] + 1, b: to[i] }) : t("over", { a: to[to.length - 1] }));
  const heights = (k: "remove" | "trim", to: readonly number[]) => <section className={`${tCard} px-[17px] py-[15px]`}><h2 className={`mb-1.5 ${tH2}`}>{t(`${k}One`)}</h2>{p[k].map((x, i) => <div key={i}>{cash(upto(to, i), null, x, (n) => at(k, i, n), `${t(`${k}One`)}, ${upto(to, i)}`)}</div>)}</section>;
  return (
    <>
      {!saved && <p className="rounded-[15px] border border-[#a34a10] bg-white px-4 py-3 text-[14px] text-[#0b1f3a]">{t("exampleSet")}</p>}
      <section className={`${tCard} px-[17px] pb-3 pt-[15px]`}><h2 className={tH2}>{t("byQ")}</h2>
        <div className="[&>div]:!justify-start [&>div]:!gap-x-7"><Radio row label={t("byQ")} value={p.by} options={BYS.map((x) => ({ value: x, label: t(`by.${x}`) }))} onChange={(by) => up({ by })} /></div><p className={tSub}>{t(`byNote.${p.by}`)}</p></section>
      {p.by !== "job" && (
        <div className="grid items-start gap-3.5 md:grid-cols-2">
          {p.by === "day" && <section className={`${tCard} px-[17px] py-[15px]`}><h2 className={`mb-1.5 ${tH2}`}>{t("by.day")}</h2>{cash(t("fullDay"), null, p.day, (day) => up({ day }))}{cash(t("halfDay"), null, p.half, (half) => up({ half }))}</section>}
          {p.by === "tree" && <>{heights("remove", REMOVE_TO)}{heights("trim", TRIM_TO)}</>}
          <section className={`${tCard} px-[17px] py-[15px]`}><h2 className={`mb-1.5 ${tH2}`}>{t("apart")}</h2>{cash(t("grind"), t("perInch"), p.stump_in, (stump_in) => up({ stump_in }))}{cash(t("grindMin"), null, p.stump_min, (stump_min) => up({ stump_min }))}{cash(t("woodLoad"), t("perTruck"), p.load, (load) => up({ load }))}</section>
          {p.by === "tree" && <section className={`${tCard} px-[17px] py-[15px]`}><h2 className={`mb-1.5 ${tH2}`}>{t("riskUp")}</h2>{RISKS.map((r) => (
            <div key={r} className={row}><label htmlFor={`risk-${r}`} className="min-w-0 flex-1">{t(`risk.${r}`)}</label><span className="flex h-[42px] w-[88px] items-center rounded-lg border border-slate-200 bg-white px-3 text-[15px] font-bold focus-within:border-[#0f766e]"><input id={`risk-${r}`} inputMode="numeric" autoComplete="off" value={p.risk[r] ? String(p.risk[r]) : ""} placeholder="0" onChange={(e) => up({ risk: { ...p.risk, [r]: Math.min(300, Number(e.target.value.replace(/\D/g, ""))) } })} className="w-full min-w-0 border-0 bg-transparent p-0 font-bold tabular-nums outline-none" />%</span></div>))}</section>}
        </div>
      )}
      {saved !== JSON.stringify(p) && <div className="sticky bottom-0 z-10 flex justify-end rounded-[15px] border border-[#d5dde6] bg-white p-3"><button type="button" disabled={busy} onClick={save} className={`${tPri} !h-[46px] max-sm:w-full`}>{busy ? tc("saving") : t("savePrices")}</button></div>}
    </>
  );
}

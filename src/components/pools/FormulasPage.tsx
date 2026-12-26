"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { PoolFormula, mergeFormulas } from "@/lib/pool-chem";
import { FormulaMode, PoolSettings, formulaPath, poolRanges } from "@/lib/pools";
import { Pick, PoolTabs, pBtn, pCard, pPri } from "@/components/pools/PoolBits";
import { useFormulaText } from "@/components/pools/formula-text";
import PoolProducts, { type ProductLink, type StockItem } from "@/components/pools/PoolProducts";
import FormulaChoice, { saveMode } from "@/components/pools/FormulaChoice";

// Paso M.3a · Fórmulas de químicos: las de BrightPro y las de la compañía
export default function FormulasPage({ companyId, boss, settings, own, products, items }: { products: ProductLink[]; items: StockItem[]; companyId: string; boss: boolean; settings: PoolSettings; own: PoolFormula[] }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const x = useFormulaText();
  const router = useRouter();
  const [mode, setMode] = useState<FormulaMode | null>(settings.formula_mode);
  const [seen, setSeen] = useState(settings.formula_mode);
  if (seen !== settings.formula_mode) { setSeen(settings.formula_mode); setMode(settings.formula_mode); }
  const [err, setErr] = useState(false);
  const ranges = useMemo(() => poolRanges(settings), [settings]);
  const list = mergeFormulas(own, mode === "mine"), edit = boss && mode === "mine", changed = own.filter((f) => f.key !== "custom");
  async function change(m: FormulaMode) {
    const prev = mode;
    setMode(m); setErr(false);
    const { error } = await saveMode(companyId, m);
    if (error) { setMode(prev); setErr(true); } else router.refresh();
  }
  async function restore() {
    if (!(await askConfirm({ title: t("restoreAllQ"), message: t("restoreAllMsg"), confirmLabel: t("restore") }))) return;
    const { error } = await createClient().from("pool_formulas").delete().eq("company_id", companyId).neq("key", "custom");
    setErr(Boolean(error)); router.refresh();
  }
  const tagOf = (f: PoolFormula) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 text-[12px] font-semibold ${f.id ? "border-[#0f766e] text-[#0f766e]" : "border-slate-400 text-slate-600"}`}>{f.id ? t("yours") : "BrightPro"}</span>;
  return (
    <>
      <PoolTabs active="formulas" />
      <div className="px-4 pb-28 pt-5 sm:px-7 sm:pb-8">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold text-[#0b1f3a]">{t("fTitle")}</h1><p className="text-[14px] text-slate-600">{t("fSub")}</p></div>
          {edit && <div className="flex flex-wrap gap-2">{changed.length > 0 && <button type="button" onClick={restore} className={pBtn}>{t("restoreAll")}</button>}<Link prefetch={false} href="/dashboard/jobs/pools/formulas/new" className={pPri}>{t("fNew")}</Link></div>}
        </div>
        {boss && <section className={`${pCard} mb-4`}><Pick label={t("choiceTitle")} value={mode} onChange={change} options={(["mine", "brightpro", "none"] as const).map((m) => ({ value: m, label: t(`modeShort.${m}`) }))} />
          {mode === "brightpro" && own.length > 0 && <p className="mt-1 text-[13px] text-slate-600">{t("keptNote")}</p>}
          {err && <p role="alert" className="mt-1 text-[14px] font-semibold text-[#be123c]">{tc("cantSave")}</p>}</section>}
        {mode === "none" ? <section className={`${pCard} text-[14.5px] text-slate-700`}>{t("modeText.none")}</section> : (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-[14px]">
                <thead><tr className="border-b border-slate-200 text-[13px] text-slate-600">{["colFor", "colProduct", "colFormula", "colWhen", "colMax", "colWhose"].map((k) => <th key={k} className="px-4 py-3 font-semibold">{t(k as never)}</th>)}{edit && <th className="px-4 py-3"><span className="sr-only">{tc("edit")}</span></th>}</tr></thead>
                <tbody>{list.map((f) => (
                  <tr key={f.id ?? f.key} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-3 font-semibold text-[#0b1f3a]">{x.title(f)}</td><td className="px-4 py-3">{x.product(f)}</td><td className="px-4 py-3">{x.what(f)}</td><td className="px-4 py-3">{x.when(f, ranges)}</td><td className="px-4 py-3">{x.max(f) ?? "—"}</td><td className="px-4 py-3">{tagOf(f)}</td>
                    {edit && <td className="px-2 py-1.5 text-right"><Link prefetch={false} href={formulaPath(f)} aria-label={t("editOf", { name: x.title(f) })} className="inline-flex h-10 items-center rounded-lg px-3 font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{tc("edit")}</Link></td>}
                  </tr>))}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 lg:hidden">{list.map((f) => {
              const body = <><span className="min-w-0 flex-1"><b className="block text-[15px] font-semibold text-[#0b1f3a]">{x.title(f)}</b><span className="block text-[13px] text-slate-600">{x.product(f)}</span><span className="block text-[13px] text-slate-600">{x.what(f)}</span></span>{tagOf(f)}</>;
              return <li key={f.id ?? f.key}>{edit ? <Link prefetch={false} href={formulaPath(f)} className="flex items-center gap-3 px-4 py-3 active:bg-slate-50">{body}<svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></Link> : <div className="flex items-center gap-3 px-4 py-3">{body}</div>}</li>;
            })}</ul>
            <p className="border-t border-slate-200 px-4 py-3 text-[13px] text-slate-600">{t("per10k")}</p>
          </section>
        )}
        <PoolProducts companyId={companyId} formulas={list} links={products} items={items} canEdit={boss} />
        <p className="mt-4 flex gap-2.5 text-[14px] text-[#0b1f3a]"><svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-[#b4123c]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5 21.5 20h-19zM12 10v4.5M12 17.3h.01" /></svg><span><b className="font-bold">{t("neverMix")}</b> {t("neverMix2")}</span></p>
      </div>
      {boss && settings.formula_mode === null && <FormulaChoice companyId={companyId} />}
    </>
  );
}

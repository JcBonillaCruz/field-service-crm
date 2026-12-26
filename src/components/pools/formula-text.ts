import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { BP_FORMULA, PoolFormula, PoolRanges, autoLimits, brightproPer10k, labelMax, lowers } from "@/lib/pool-chem";

// Paso M.3a · Una fórmula en palabras: para qué es, qué hace, cuándo se usa y cuánto es lo más
export function useFormulaText() {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  const n = (x: number) => x.toLocaleString(tag, { maximumFractionDigits: 2 });
  const unit = (f: Pick<PoolFormula, "unit">) => t(`unit.${f.unit}`);
  return {
    n, unit,
    title: (f: PoolFormula) => (f.key === "custom" ? f.name ?? "" : t(`f.${f.key}.title`)),
    product: (f: PoolFormula) => (f.product || (f.key === "custom" ? "" : t(`f.${f.key}.product`))) + (f.strength ? ` ${n(f.strength)}%` : ""),
    what: (f: PoolFormula) => {
      if (f.key === "custom") return t("perVisit", { a: n(f.data.amount ?? 0), u: unit(f), per: n(f.data.per ?? 10000) });
      if (f.method === "table") return t("byTable");
      if (f.method === "brightpro" && BP_FORMULA[f.key].computed) return t("computed");
      const fixed = f.method === "fixed", a = fixed ? f.data.amount ?? 0 : Math.round(brightproPer10k(f.key, f.strength) * 100) / 100, c = fixed ? f.data.change ?? 0 : BP_FORMULA[f.key].change;
      const s = t(lowers(f.key) ? "lowersBy" : "raisesBy", { a: n(a), u: unit(f), c: n(c), m: t(`f.${f.key}.measure`) });
      return fixed && f.data.per && f.data.per !== 10000 ? t("inGallons", { s, per: n(f.data.per) }) : s;
    },
    when: (f: PoolFormula, r: PoolRanges) => {
      if (f.key === "custom") return t("everyVisit");
      if (f.when_at == null && f.key === "chlorine") return t("belowMin");
      const w = n(f.when_at ?? autoLimits(f.key, { cya: 40, kind: "chlorine" }, r).when);
      return t(lowers(f.key) ? "above" : "below", { w });
    },
    max: (f: PoolFormula) => { const m = f.max_day ?? labelMax(f.key, f.strength); return m == null ? null : t("maxDay", { a: n(Math.round(m * 10) / 10), u: unit(f) }); },
  };
}

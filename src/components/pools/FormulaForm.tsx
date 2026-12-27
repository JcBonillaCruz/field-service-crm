"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { BP_FORMULA, FormulaMethod, FormulaUnit, PoolFormula, PoolWater, autoLimits, brightproFormula, formulaDose, formulaWarnings, hasTable, labelMax, lowers, startTable } from "@/lib/pool-chem";
import { PoolSettings, numOf, poolRanges } from "@/lib/pools";
import { inputClass } from "@/components/customers/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import { NumField, Pick, pBtn, pCard, pH2, pLab, pPri } from "@/components/pools/PoolBits";
import { useFormulaText } from "@/components/pools/formula-text";
import { saveMode } from "@/components/pools/FormulaChoice";

// =====================================================================
// Paso M.3a · Editar una fórmula: cantidad fija, tabla por pH o el cálculo de BrightPro, con sus límites y "Pruébala".
// La cuenta la hace siempre lib/pool-chem.ts: lo que se ve aquí es lo mismo que verá el técnico.
// =====================================================================
const s = (n: number | null | undefined) => (n == null ? "" : String(n));
const READ0: Record<string, string> = { chlorine: "1", acid: "7.9", soda_ash: "7", bicarb: "60", cya: "20", calcium: "150", salt: "2500" };

export default function FormulaForm({ companyId, settings, formula: f0 }: { companyId: string; settings: PoolSettings; formula: PoolFormula }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const x = useFormulaText();
  const tag = intlTag(useLocale());
  const router = useRouter();
  const key = f0.key, custom = key === "custom", bp = custom ? null : BP_FORMULA[key], r = poolRanges(settings);
  const auto = custom ? null : autoLimits(key, { cya: 40, kind: "chlorine" }, r);
  const [v, setV] = useState({
    name: f0.name ?? "", product: f0.product ?? "", strength: s(f0.strength), amount: s(f0.data.amount ?? bp?.amount), change: s(f0.data.change ?? bp?.change), per: s(f0.data.per ?? 10000),
    when: s(f0.when_at), target: s(f0.target), max: s(f0.max_day), gal: "18000", read: READ0[key] ?? "", ta: "90", cya: "40",
  });
  const [unit, setUnit] = useState<FormulaUnit>(f0.unit);
  const [method, setMethod] = useState<FormulaMethod>(f0.method);
  const [table, setTable] = useState<[number, string][]>(() => (hasTable(key) ? (f0.data.table ?? startTable(key as "acid" | "soda_ash")).map(([p, o]) => [p, String(o)]) : []));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<typeof v>) => { setErr(""); setV((o) => ({ ...o, ...p })); };
  const now: PoolFormula = {
    ...f0, name: v.name.trim() || null, product: v.product.trim() || null, strength: numOf(v.strength), unit, method: custom ? "fixed" : method,
    data: custom ? { amount: numOf(v.amount) ?? 0, per: numOf(v.per) ?? 10000 } : method === "fixed" ? { amount: numOf(v.amount) ?? 0, change: numOf(v.change) ?? 0, per: numOf(v.per) ?? 10000 } : method === "table" ? { table: table.map(([p, o]) => [p, numOf(o) ?? 0]) } : {},
    when_at: numOf(v.when), target: numOf(v.target), max_day: numOf(v.max),
  };
  const read = numOf(v.read) ?? 0;
  const w: PoolWater = { gal: numOf(v.gal) ?? 0, kind: key === "salt" ? "salt" : "chlorine", tempF: 80, fc: key === "chlorine" ? read : 2, ph: key === "acid" || key === "soda_ash" ? read : 7.5, ta: key === "bicarb" ? read : numOf(v.ta) ?? 90,
    cya: key === "cya" ? read : numOf(v.cya) ?? 40, ch: key === "calcium" ? read : 250, salt: key === "salt" ? read : null };
  const mine = formulaDose(now, w, r), theirs = custom ? null : formulaDose({ ...brightproFormula(key), strength: now.strength ?? bp!.strength, when_at: now.when_at, target: now.target }, w, r);
  const warns = formulaWarnings(now), top = labelMax(key, now.strength), u = x.unit(now), title = custom ? (f0.id ? f0.name! : t("fNew")) : x.title(f0);
  const measure = custom ? "" : t(`f.${key}.measure`);

  async function save() {
    if (busy) return;
    if (custom && !now.name) return setErr(t("eName"));
    if (now.method === "fixed" && (!now.data.amount || !now.data.per || (!custom && !now.data.change))) return setErr(t("eAmount"));
    if (now.strength != null && (now.strength <= 0 || now.strength > 100)) return setErr(t("eStrength"));
    if (now.max_day === 0) return setErr(t("eMax"));
    if (!custom) {
      const wh = now.when_at ?? auto!.when, tg = now.target ?? auto!.target;
      if (lowers(key) ? tg > wh : tg < wh) return setErr(t(lowers(key) ? "eOrderDown" : "eOrderUp"));
      if (method === "table" && !now.data.table!.some(([, o]) => o > 0)) return setErr(t("eAmount"));
    }
    if (warns.length && !(await askConfirm({ title: t("sureQ"), message: warns.map((k) => t(`warn.${k}`, { n: x.n(top ?? 0), u })).join(" "), confirmLabel: t("saveAnyway"), tone: "danger" }))) return;
    setBusy(true); setErr("");
    const sb = createClient();
    const row = { name: custom ? now.name : null, product: now.product, strength: now.strength, unit, method: now.method, data: now.data, when_at: custom ? null : now.when_at, target: custom ? null : now.target, max_day: now.max_day };
    const res = f0.id ? await sb.from("pool_formulas").update(row).eq("id", f0.id).select("id") : await sb.from("pool_formulas").insert({ ...row, company_id: companyId, key }).select("id");
    if (res.error || !res.data?.length) { setBusy(false); return setErr(tc("cantSave")); }
    if (settings.formula_mode !== "mine") await saveMode(companyId, "mine");
    router.push("/dashboard/jobs/pools/formulas"); router.refresh();
  }
  async function drop() {
    if (!f0.id || busy) return;
    if (!(await askConfirm({ title: custom ? t("delFQ", { name: title }) : t("restoreQ", { name: title }), message: custom ? t("delFMsg") : t("restoreMsg"), confirmLabel: custom ? tc("delete") : t("restore"), tone: "danger" }))) return;
    setBusy(true);
    const { error } = await createClient().from("pool_formulas").delete().eq("id", f0.id);
    if (error) { setBusy(false); return setErr(tc("cantSave")); }
    if (custom) await createClient().from("pool_products").delete().eq("company_id", companyId).eq("key", f0.id);
    router.push("/dashboard/jobs/pools/formulas"); router.refresh();
  }
  const text = (id: string, label: string, val: string, on: (q: string) => void, ph: string, max: number) => <div><label htmlFor={id} className={pLab}>{label}</label><input id={id} value={val} maxLength={max} placeholder={ph} autoComplete="off" onChange={(e) => on(e.target.value)} className={inputClass} /></div>;
  const row = "grid grid-cols-2 gap-3 sm:grid-cols-3";
  const buttons = <><Link prefetch={false} href="/dashboard/jobs/pools/formulas" className={pBtn}>{tc("cancel")}</Link><button type="button" onClick={save} disabled={busy} className={`${pPri} min-w-28`}>{busy ? tc("saving") : tc("save")}</button></>;
  const line = "flex items-baseline justify-between gap-3";
  return (
    <div className="px-4 pb-28 pt-5 sm:px-7 sm:pb-8">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold text-[#0b1f3a]">{title}</h1>
          <p className="text-[14px] text-slate-600">{f0.id ? t("changedBy", { who: f0.updated_by_name ?? "", date: f0.updated_at ? new Date(f0.updated_at).toLocaleDateString(tag, { day: "numeric", month: "short", year: "numeric" }) : "" }) : custom ? t("fNewSub") : t("startsBp")}</p></div>
        <div className="flex flex-wrap gap-2">{f0.id && <button type="button" onClick={drop} disabled={busy} className={pBtn}>{custom ? tc("delete") : t("backToBp")}</button>}<span className="hidden gap-2 sm:flex">{buttons}</span></div>
      </div>
      {err && <p role="alert" className="mb-3 rounded-lg bg-[#fff1f2] px-3 py-2.5 text-[14px] font-semibold text-[#be123c]">{err}</p>}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <section className={pCard}><h2 className={`${pH2} mb-3`}>{t("whichProduct")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {custom && <div className="sm:col-span-2">{text("f-name", t("fName"), v.name, (name) => set({ name }), t("fNamePh"), 60)}</div>}
              {text("f-prod", t("colProduct"), v.product, (product) => set({ product }), custom ? t("fProductPh") : t(`f.${key}.product`), 80)}
              {(custom || bp!.strength != null) && <NumField id="f-str" label={t("strength")} unit="%" value={v.strength} onChange={(strength) => set({ strength })} placeholder={bp?.strength ? String(bp.strength) : tc("optional")} />}
            </div></section>
          <section className={pCard}><h2 className={`${pH2} mb-2`}>{t("howTitle")}</h2>
            {!custom && <Pick label={t("howTitle")} value={method} onChange={(m) => { setErr(""); setMethod(m); }} options={(["fixed", ...(hasTable(key) ? ["table"] : []), "brightpro"] as FormulaMethod[]).map((m) => ({ value: m, label: t(`method.${m}`) }))} />}
            <div className="mt-2">
              {custom ? <div className={row}><NumField id="f-amt" label={t("put")} value={v.amount} onChange={(amount) => set({ amount })} />
                <div><p className={pLab}>{t("unitLbl")}</p><SelectMenu value={unit} ariaLabel={t("unitLbl")} onChange={(q) => setUnit(q as FormulaUnit)} options={(["fl_oz", "oz", "lb", "tab"] as const).map((q) => ({ value: q, label: t(`unitLong.${q}`) }))} /></div>
                <NumField id="f-per" label={t("inEach")} unit={t("gal")} value={v.per} onChange={(per) => set({ per })} /></div>
                : method === "fixed" ? <div className={row}><NumField id="f-amt" label={t("put")} unit={u} value={v.amount} onChange={(amount) => set({ amount })} />
                  <NumField id="f-per" label={t("inEach")} unit={t("gal")} value={v.per} onChange={(per) => set({ per })} />
                  <NumField id="f-chg" label={t(lowers(key) ? "toLower" : "toRaise")} unit={measure} value={v.change} onChange={(change) => set({ change })} /></div>
                : method === "table" ? <><p className="mb-3 text-[14px] text-slate-600">{t("tableHint")}</p><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{table.map(([p, o], i) => <NumField key={p} id={`f-t${i}`} label={`pH ${x.n(p)}`} unit={u} value={o} onChange={(q) => { setErr(""); setTable((l) => l.map((z, n) => (n === i ? [z[0], q] : z))); }} />)}</div></>
                : <p className="text-[14px] text-slate-600">{bp!.computed ? t("bpComputed") : `${x.what({ ...now, method: "brightpro" })}. ${t("per10k")}`}</p>}
            </div></section>
          <section className={pCard}><h2 className={`${pH2} mb-3`}>{t("limits")}</h2>
            <div className={row}>
              {!custom && <><NumField id="f-when" label={t(lowers(key) ? "ifAbove" : "ifBelow")} unit={measure} value={v.when} onChange={(when) => set({ when })} placeholder={key === "chlorine" ? t("byCya") : x.n(auto!.when)} />
                <NumField id="f-goal" label={t("leaveAt")} unit={measure} value={v.target} onChange={(target) => set({ target })} placeholder={x.n(auto!.target)} /></>}
              <NumField id="f-max" label={t("maxLbl")} unit={u} value={v.max} onChange={(max) => set({ max })} placeholder={top != null ? x.n(Math.round(top * 10) / 10) : t("noMax")} className="col-span-2 sm:col-span-1" />
            </div>
            <p className="mt-2 text-[13px] text-slate-600">{custom ? t("maxHint") : t("limitsHint")}</p></section>
        </div>
        <section className={`${pCard} lg:sticky lg:top-4`}><h2 className={`${pH2} mb-3`}>{t("tryTitle")}</h2>
          <div className="grid grid-cols-2 gap-3"><NumField id="t-gal" label={t("tabPool")} unit={t("gal")} value={v.gal} onChange={(gal) => set({ gal })} />
            {!custom && <NumField id="t-read" label={t("youRead", { m: t(`f.${key}.reading`) })} value={v.read} onChange={(q) => set({ read: q })} />}
            {hasTable(key) && <><NumField id="t-ta" label={t("alk")} unit="ppm" value={v.ta} onChange={(ta) => set({ ta })} /><NumField id="t-cya" label="CYA" unit="ppm" value={v.cya} onChange={(cya) => set({ cya })} /></>}
            {key === "chlorine" && <NumField id="t-cya" label="CYA" unit="ppm" value={v.cya} onChange={(cya) => set({ cya })} />}</div>
          <div aria-live="polite" className="mt-4 border-t border-slate-100 pt-4">
            <p className={line}><span className="text-[14px] text-slate-700">{t("techSees")}</span><b className="text-[24px] font-bold text-[#0b1f3a]">{mine.needed ? `${x.n(mine.amount)} ${u}` : t("nothing")}</b></p>
            {theirs && method !== "brightpro" && <p className={`${line} mt-1 text-[14px] text-slate-600`}><span>{t("withBp")}</span><span>{theirs.needed ? `${x.n(theirs.amount)} ${t(`unit.${bp!.unit}`)}` : t("nothing")}</span></p>}
            {mine.capped && <p className="mt-3 border-l-4 border-[#c2570f] pl-3 text-[14px] text-[#0b1f3a]">{t("capped", { raw: x.n(mine.raw), max: x.n(mine.max ?? 0), u })}</p>}
            {warns.map((k) => <p key={k} className="mt-3 border-l-4 border-[#d3183f] pl-3 text-[14px] text-[#0b1f3a]">{t(`warn.${k}`, { n: x.n(top ?? 0), u })}</p>)}
          </div></section>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:hidden [&>*]:flex-1">{buttons}</div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { PoolFormula } from "@/lib/pool-chem";
import { guessPerUnit, numOf } from "@/lib/pools";
import SearchSelect from "@/components/ui/SearchSelect";
import { useFormulaText } from "@/components/pools/formula-text";
import { pCard, pH2 } from "@/components/pools/PoolBits";

// Paso M.3b · De qué producto del inventario sale cada químico. Al guardar la visita se descuenta de la troca del técnico.
export type ProductLink = { key: string; item_id: string; per_unit: number };
export type StockItem = { id: string; name: string; unit: string | null };
export default function PoolProducts({ companyId, formulas, links: l0, items, canEdit }: { companyId: string; formulas: PoolFormula[]; links: ProductLink[]; items: StockItem[]; canEdit: boolean }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const x = useFormulaText();
  const router = useRouter();
  const [links, setLinks] = useState(l0);
  const [half, setHalf] = useState<Record<string, string>>({}); // escogió producto pero falta decir cuánto trae
  const [err, setErr] = useState(false);
  async function save(key: string, item_id: string, per_unit: number) {
    const prev = links; setErr(false);
    setLinks((l) => [...l.filter((k) => k.key !== key), { key, item_id, per_unit }]); setHalf((h) => { const { [key]: _, ...rest } = h; return rest; });
    const { error } = await createClient().from("pool_products").upsert({ company_id: companyId, key, item_id, per_unit }, { onConflict: "company_id,key" });
    if (error) { setLinks(prev); setErr(true); } else router.refresh();
  }
  async function drop(key: string) {
    const prev = links; setErr(false); setLinks((l) => l.filter((k) => k.key !== key)); setHalf((h) => { const { [key]: _, ...rest } = h; return rest; });
    const { error } = await createClient().from("pool_products").delete().eq("company_id", companyId).eq("key", key);
    if (error) { setLinks(prev); setErr(true); } else router.refresh();
  }
  return (
    <section className={`${pCard} mt-4`}><h2 className={pH2}>{t("invTitle")}</h2><p className="mb-2 text-[14px] text-slate-600">{t("invText")}</p>
      {!items.length ? <p className="text-[14px] text-[#0b1f3a]">{t("invNone")} <Link prefetch={false} href="/dashboard/inventory" className="font-semibold text-[#0f766e] hover:underline">{t("invGo")}</Link></p> : (
        <div className="divide-y divide-slate-100">{formulas.map((f) => {
          const key = f.key === "custom" ? f.id! : f.key, link = links.find((k) => k.key === key), itemId = half[key] ?? link?.item_id ?? "", item = items.find((i) => i.id === itemId), u = x.unit(f);
          return (
            <div key={key} className="grid items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.3fr)]">
              <span className="min-w-0"><b className="block text-[14.5px] font-semibold text-[#0b1f3a]">{x.product(f) || x.title(f)}</b></span>
              {canEdit ? <div className="flex min-w-0 gap-2"><div className="min-w-0 flex-1"><SearchSelect value={itemId} ariaLabel={t("invPick", { name: x.product(f) })} placeholder={t("invChoose")} options={items.map((i) => ({ value: i.id, label: i.name, hint: i.unit ?? "" }))}
                onChange={(id) => { const i = items.find((q) => q.id === id), g = guessPerUnit(i?.unit ?? null, f.unit); if (g) save(key, id, g); else setHalf((h) => ({ ...h, [key]: id })); }} /></div>
                {link && <button type="button" onClick={() => drop(key)} className="h-11 shrink-0 rounded-lg px-2 text-[13.5px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tc("remove")}</button>}</div> : <span className="text-[14px] text-slate-700">{item?.name ?? t("invNot")}</span>}
              {item && <label className="flex items-center gap-2 text-[14px] text-slate-700">{t("invEach", { unit: item.unit || t("invUnit") })}
                <input key={`${itemId}-${link?.per_unit}`} inputMode="decimal" disabled={!canEdit} defaultValue={half[key] ? "" : link?.per_unit ?? ""} onBlur={(e) => { const n = numOf(e.target.value); if (n && n > 0 && (half[key] || n !== link?.per_unit)) save(key, itemId, n); }}
                  className={`h-11 w-20 rounded-lg border bg-white px-2 text-center text-[16px] font-semibold text-[#0b1f3a] outline-none focus:border-[#0f766e] sm:text-[14.5px] ${half[key] ? "border-[#c2570f]" : "border-slate-300"}`} />{u}</label>}
              {half[key] && <p className="text-[13px] font-semibold text-[#a34a10] md:col-start-3">{t("invAsk")}</p>}
            </div>
          );
        })}</div>)}
      {err && <p role="alert" className="mt-2 text-[14px] font-semibold text-[#be123c]">{tc("cantSave")}</p>}
    </section>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { ItemType } from "@/lib/catalog";

// Lo que se comparte al cambiar entre Producto y Servicio, para no perder lo ya escrito
export type GoodsDraft = { sku: string; category: string | null; location: string; qty: string; min: string; cost: string; buyUnit: string; perBuy: string; photos: Blob[] };
export type ItemDraft = { name: string; unit: string; price: string; description: string; taxable: boolean; accounts: Record<ItemType, string>; goods?: GoodsDraft };
// Paso P.1: el formulario se abrió desde Ventas → Nuevo
export type SalesMode = { draft: ItemDraft; onKind: (kind: ItemType, draft: ItemDraft) => void; cloneImage?: string };

// Producto / Servicio en casillas: el círculo se llena al escoger
export default function KindPicker({ value, onChange }: { value: ItemType; onChange: (v: ItemType) => void }) {
  const t = useTranslations("itemForm");
  const cards: [ItemType, string, string][] = [["goods", t("kGoods"), t("kGoodsHint")], ["service", t("kService"), t("kServiceHint")]];
  return (
    <div className="border-b border-slate-200 bg-[#fafbfc] px-5 py-5 sm:px-8">
      <div role="radiogroup" aria-label={t("type")} className="grid max-w-[560px] gap-3 sm:grid-cols-2">
        {cards.map(([k, title, hint]) => {
          const on = value === k;
          return (
            <label key={k} className={`flex cursor-pointer gap-3 rounded-[14px] border-[1.5px] p-3.5 transition-colors focus-within:ring-2 focus-within:ring-[#14a39a]/40 ${on ? "border-[#14a39a] bg-[#e9f7f4]" : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <input type="radio" name="item-kind" checked={on} onChange={() => onChange(k)} className="sr-only" />
              <span aria-hidden="true" className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300 bg-white"}`}>
                {on && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-500">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useTranslations } from "next-intl";
import type { SupplyCharge } from "@/lib/crew-supplies";

// Paso 7.6: daños o faltantes de suministros que el dueño/manager decidió descontar del pago de esta persona
export default function SupplyChargesBox({ list, money }: { list: SupplyCharge[]; money: (v: number) => string }) {
  const t = useTranslations("supplies");
  const total = list.reduce((a, c) => a + c.amount, 0);
  return (
    <div className="mt-3 rounded-xl border border-[#fecdd3] bg-white lg:max-w-[calc(50%-0.375rem)]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <p className="text-[13px] font-semibold text-[#0b1f3a]">{t("payChargesTitle")}</p>
        <p className="text-[13px] font-semibold text-[#be123c]">−{money(total)}</p>
      </div>
      <ul className="divide-y divide-slate-50 px-3">
        {list.map((c, i) => (
          <li key={i} className="flex items-center justify-between gap-2 py-1.5 text-[12.5px]">
            <span className="min-w-0 truncate text-slate-600">{c.qty} × {c.supply_name} · {t(`col.${c.kind}`)} · {c.happened_on}</span>
            <span className="shrink-0 text-[#be123c]">−{money(c.amount)}</span>
          </li>
        ))}
      </ul>
      <p className="px-3 pb-2 text-[11.5px] text-slate-400">{t("payChargesHint")}</p>
    </div>
  );
}

"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import StockModal from "@/components/inventory/StockModal";
import { InvItem, InvLocation, InvStock, invError, pingAlerts, qtyFmt } from "@/lib/inventory";
import { useTranslations } from "next-intl";
import { useInvTx } from "@/i18n/useInvTx";

type Props = {
  companyId: string; item: InvItem; locations: InvLocation[]; rows: InvStock[];
  onDone: (msg: string, ok: boolean) => void; size?: "sm" | "lg";
};

// Ajuste rápido de stock:
//   · + / − con UN clic → suma o resta 1 unidad (queda firmado como movimiento)
//   · el botón de en medio abre un mini panel para cantidades, ubicación y motivo
export default function QuickAdjust({ companyId, item, locations, rows, onDone, size = "sm" }: Props) {
  const t = useTranslations("invAdjust");
  const ix = useInvTx();
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(false);
  const [bigMode, setBigMode] = useState<"add" | "remove" | "set">("add");
  const def = locations.find((l) => l.is_default) ?? locations[0];
  const qtyAt = (id: string) => Number(rows.find((r) => r.location_id === id)?.qty ?? 0);
  // Para restar: la bodega principal si tiene; si no, la ubicación con más unidades
  const removeFrom = () => (def && qtyAt(def.id) > 0 ? def : [...locations].sort((a, b) => qtyAt(b.id) - qtyAt(a.id))[0]);

  async function move(kind: string, qty: number, from: string | null, to: string | null, reason: string) {
    setBusy(true);
    const { error } = await createClient().rpc("inv_move", {
      p_company: companyId, p_item: item.id, p_kind: kind, p_qty: qty, p_from: from, p_to: to, p_reason: reason,
    });
    setBusy(false);
    if (error) { onDone(ix.err(invError(error)), false); return false; }
    pingAlerts();
    onDone(`${item.name}: ${kind === "receive" || to ? "+" : "−"}${qtyFmt(qty)}`, true);
    return true;
  }

  const plus = () => def && move("receive", 1, null, def.id, "Quick add");
  const minus = () => {
    const loc = removeFrom();
    if (!loc || qtyAt(loc.id) <= 0) return onDone(t("outOf", { name: item.name }), false);
    // Quitar de una van pide nota → abre la ventana grande en "Quitar"
    if (loc.kind === "van") { setBigMode("remove"); setBig(true); return; }
    move("adjust", 1, loc.id, null, "Quick remove");
  };

  const btn = size === "lg" ? "h-10 w-10 rounded-xl" : "h-8 w-8 rounded-lg";
  const icon = size === "lg" ? "h-5 w-5" : "h-4 w-4";
  return (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" disabled={busy} onClick={minus} aria-label={t("remove1", { name: item.name })} title={t("remove1t")}
        className={`group/q flex ${btn} items-center justify-center border border-slate-200 bg-white text-slate-600 transition-all duration-150 hover:border-[#fda4af] hover:bg-[#fff1f2] hover:text-[#be123c] active:scale-90 disabled:opacity-50`}>
        <svg viewBox="0 0 20 20" className={`${icon} transition-transform duration-150 group-hover/q:scale-110`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 10h10" /></svg>
      </button>
      {/* Paso 6.21b: el botón de en medio abre la ventana grande (cantidad escrita a mano, ubicación, motivo y nota) */}
      <button type="button" disabled={busy} onClick={() => { setBigMode("add"); setBig(true); }} aria-label={t("adjust")} title={t("adjust")}
        className={`flex ${size === "lg" ? "h-10 px-3 rounded-xl" : "h-8 px-2 rounded-lg"} items-center justify-center text-slate-400 transition-all duration-150 hover:bg-slate-100 hover:text-[#0f766e] disabled:opacity-50`}>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4" /></svg>
      </button>
      <StockModal open={big} onClose={() => setBig(false)} companyId={companyId} item={item} locations={locations} rows={rows} onDone={onDone} initialMode={bigMode} initialLocation={bigMode === "remove" ? removeFrom()?.id : undefined} />
      <button type="button" disabled={busy} onClick={plus} aria-label={t("add1", { name: item.name })} title={t("add1t")}
        className={`group/q flex ${btn} items-center justify-center border border-slate-200 bg-white text-slate-600 transition-all duration-150 hover:border-[#99e0d2] hover:bg-[#e9f7f4] hover:text-[#0f766e] active:scale-90 disabled:opacity-50`}>
        <svg viewBox="0 0 20 20" className={`${icon} transition-transform duration-150 group-hover/q:rotate-90`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 5v10M5 10h10" /></svg>
      </button>
    </div>
  );
}

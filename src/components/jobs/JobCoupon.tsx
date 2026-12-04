"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";

// =====================================================================
// Paso 7.3c · Código promocional del trabajo: se ve en "Cotización y factura" y se puede quitar.
// Al quitarlo, el descuento regresa al renglón y al estimado, y el código vuelve a quedar disponible
// (el contador del cupón baja). Si el trabajo ya tiene factura, el código se cambia en la factura.
// =====================================================================
type Use = { amount: number; coupons: { code: string; name: string | null; discount_type: string; discount_value: number } | null };
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function JobCoupon({ jobId, canRemove, onChanged, onToast }: { jobId: string; canRemove: boolean; onChanged: () => void; onToast: (m: string, err?: boolean) => void }) {
  const t = useTranslations("jobCoupon");
  const [use, setUse] = useState<Use | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    createClient().from("coupon_uses").select("amount, coupons(code, name, discount_type, discount_value)").eq("kind", "job").eq("ref_id", jobId).limit(1).maybeSingle()
      .then(({ data }) => { if (alive) setUse((data as unknown as Use | null) ?? null); }, () => null);
    return () => { alive = false; };
  }, [jobId]);
  if (!use?.coupons) return null;
  const c = use.coupons;
  async function remove() {
    if (!(await askConfirm({ title: t("removeQ", { c: c.code }), message: t("removeMsg"), confirmLabel: t("remove"), tone: "danger" }))) return;
    setBusy(true);
    const { error } = await createClient().rpc("job_coupon_remove", { p_job: jobId });
    setBusy(false);
    if (error) return onToast(error.message.includes("BAD_COUPON") ? t("hasInvoice") : t("error"), true);
    setUse(null); onToast(t("removed", { c: c.code })); onChanged();
  }
  return (
    <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-[#cfeae2] bg-[#f6fbf9] px-3 py-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#0f766e] ring-1 ring-[#cfeae2]">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5V5A1.5 1.5 0 0 1 5 3.5h3.5l8 8-5 5-8-8z" /><circle cx="7" cy="7" r="1" fill="currentColor" /></svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold text-[#0b1f3a]">{t("code", { c: c.code })}</span>
        <span className="block truncate text-[12px] text-slate-500">{c.discount_type === "percent" ? `−${+c.discount_value}%` : `−${money(Number(c.discount_value))}`}{c.name ? ` · ${c.name}` : ""}</span>
      </span>
      {canRemove && <button type="button" disabled={busy} onClick={remove} className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-slate-600 transition-colors hover:border-[#be123c] hover:text-[#be123c] disabled:opacity-50">{t("remove")}</button>}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import SearchSelect from "@/components/ui/SearchSelect";
import SelectMenu from "@/components/ui/SelectMenu";
import { PAID_PLANS, PLAN_MONTHS, Prices } from "@/lib/billing";
import AdminIcon from "@/components/admin/AdminIcon";
import { btn, btnPrimary } from "@/components/admin/ui";

type Plan = (typeof PAID_PLANS)[number];
const METHODS = ["Zelle", "Cel", "Cash", "Check"];
const fld = "h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] outline-none focus:border-[#0f766e] focus:bg-white";

// Paso 6.27 · Registrar un pago desde cualquier pantalla: extiende el acceso al momento
export default function RegisterPayment({ companies, prices, label, defaultCompany = "", primary = false }: {
  companies: { id: string; name: string }[]; prices: Prices; label?: string; defaultCompany?: string; primary?: boolean;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [co, setCo] = useState(defaultCompany);
  const [plan, setPlan] = useState<Plan>("monthly");
  const [amount, setAmount] = useState(String(prices.monthly));
  const [method, setMethod] = useState("Zelle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setAmount(String(prices[plan])); }, [plan, prices]);
  useEffect(() => { if (open) setCo(defaultCompany); }, [open, defaultCompany]);

  async function save() {
    if (!co) { setErr(t("x.pickCompany")); return; }
    setBusy(true); setErr(null);
    const r = await fetch("/api/admin/company", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: co, action: "pay", months: PLAN_MONTHS[plan], plan, amount: Number(amount) || 0, method, note }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(t("error")); return; }
    setOpen(false); setNote(""); router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={primary ? btnPrimary : btn}><AdminIcon name="plus" size={15} />{label ?? t("registerPay")}</button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-[#0b1f3a]/30 p-3 pt-16 sm:p-6 sm:pt-24" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="w-full max-w-[520px] rounded-[18px] bg-white shadow-[0_30px_80px_rgba(11,31,58,0.25)]">
            <div className="flex items-center gap-3 border-b border-[#eef1f4] px-6 py-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#e2f3ef] text-[#0f766e]"><AdminIcon name="cash" size={18} /></span>
              <h2 className="flex-1 text-[17px] font-extrabold">{t("registerPay")}</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("x.close")} className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#e1e5ea] text-[#334155] transition-transform hover:rotate-90 hover:text-red-600">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="space-y-4 px-6 py-5">
              <div><p className="mb-1.5 text-[12.5px] font-bold">{t("col.company")}</p>
                <SearchSelect value={co} onChange={setCo} options={companies.map((c) => ({ value: c.id, label: c.name }))} placeholder={t("x.pickCompany")} ariaLabel={t("col.company")} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><p className="mb-1.5 text-[12.5px] font-bold">{t("pPlan")}</p>
                  <SelectMenu value={plan} onChange={(v) => setPlan(v as Plan)} options={PAID_PLANS.map((p) => ({ value: p, label: `${t(`plan.${p}`)} · $${prices[p]}` }))} ariaLabel={t("pPlan")} /></div>
                <div><p className="mb-1.5 text-[12.5px] font-bold">{t("method")}</p>
                  <SelectMenu value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: t(`m.${m}`) }))} ariaLabel={t("method")} /></div>
              </div>
              <label className="block text-[12.5px] font-bold">{t("amount")}<input className={`${fld} mt-1.5`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <label className="block text-[12.5px] font-bold">{t("note")}<input className={`${fld} mt-1.5`} placeholder={t("notePh")} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <p className="text-[12.5px] text-[#5b6675]">{t("x.payExtends", { n: PLAN_MONTHS[plan] })}</p>
              {err && <p className="text-[13.5px] font-semibold text-red-600">{err}</p>}
            </div>
            <div className="flex justify-end gap-2.5 border-t border-[#eef1f4] bg-[#fafbfc] px-6 py-4">
              <button type="button" onClick={() => setOpen(false)} className={btn}>{t("x.cancel")}</button>
              <button type="button" onClick={save} disabled={busy} className={btnPrimary}><AdminIcon name="check" size={15} />{t("registerPay")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

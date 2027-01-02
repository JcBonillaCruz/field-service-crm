"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { askConfirm } from "@/lib/confirm";
import PlanPicker, { type PickerData } from "@/components/billing/PlanPicker";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

async function post(body: unknown) {
  const r = await fetch("/api/billing/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = (r ? await r.json().catch(() => ({})) : {}) as { error?: string; url?: string };
  return { ok: Boolean(r?.ok), ...j };
}

// Paso 10.4b · Botones de la tarjeta "Tu plan": Cambiar plan · Administrar (usuarios extra, cancelar o volver a renovar)
export function PlanButtons({ picker, hasAuto, cancelAtEnd, primaryLabel }: { picker: PickerData; hasAuto: boolean; cancelAtEnd: boolean; primaryLabel: string }) {
  const t = useTranslations("billingPage");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function renew(on: boolean) {
    setMenu(false);
    if (!on && !(await askConfirm({ title: t("cancelTitle"), message: t("cancelMsg") + (picker.rises ? ` ${t("cancelRises", { c: picker.rises.name, v: `$${picker.rises.price.toFixed(2)}`, p: t(`per.${picker.rises.plan}`) })}` : ""), confirmLabel: t("cancelYes"), tone: "danger" }))) return;
    const r = await post({ action: "renew", on, companyId: picker.companyId });
    if (!r.ok) setErr(r.error || t("error")); else router.refresh();
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={() => setOpen(true)} className="whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#152b4d]">{primaryLabel}</button>
        {hasAuto && (
          <div className="relative">
            <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} className="whitespace-nowrap rounded-xl border border-[#dfe4e8] bg-white px-4 py-2.5 text-[14px] font-bold text-[#0b1f3a] hover:border-[#c9d3da]">{t("manage")} ▾</button>
            {menu && (
              <div className="absolute left-0 top-full z-20 mt-1.5 w-[230px] overflow-hidden rounded-xl border border-[#e6e9ed] bg-white py-1 shadow-[0_14px_36px_rgba(11,31,58,0.14)]">
                <button type="button" onClick={() => { setMenu(false); setOpen(true); }} className="block w-full px-4 py-2.5 text-left text-[13.5px] font-semibold hover:bg-[#f4f6f8]">{t("addUsers")}</button>
                {cancelAtEnd
                  ? <button type="button" onClick={() => renew(true)} className="block w-full px-4 py-2.5 text-left text-[13.5px] font-semibold text-[#0f766e] hover:bg-[#f4f6f8]">{t("renewAgain")}</button>
                  : <button type="button" onClick={() => renew(false)} className="block w-full px-4 py-2.5 text-left text-[13.5px] font-semibold text-red-600 hover:bg-red-50">{t("cancelRenew")}</button>}
              </div>
            )}
          </div>
        )}
      </div>
      {err && <p className="mt-2 text-[13px] font-semibold text-red-600">{err}</p>}
      {open && <PlanPicker open onClose={() => setOpen(false)} data={picker} />}
    </div>
  );
}

// "Datos de facturación · Cambiar": nombre y dirección que salen en las facturas de BrightPro
export function DetailsButton({ name, address }: { name: string; address: string }) {
  const t = useTranslations("billingPage");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(name);
  const [a, setA] = useState(address);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true); setErr(null);
    const r = await post({ action: "details", name: n, address: a });
    setBusy(false);
    if (!r.ok) { setErr(r.error || t("error")); return; }
    setOpen(false); router.refresh();
  }
  const fld = "mt-1.5 h-11 w-full rounded-xl border border-[#dfe4e9] px-3 text-[14.5px] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="whitespace-nowrap rounded-xl border border-[#dfe4e8] bg-white px-3.5 py-2 text-[13.5px] font-bold text-[#0b1f3a] hover:border-[#c9d3da]">{t("change")}</button>
      <FloatModal open={open} onClose={() => setOpen(false)} label={t("details")} width={440}>
        <div className="flex items-center justify-between border-b border-[#eef1f4] px-5 py-4"><h2 className="text-[16px] font-extrabold">{t("details")}</h2><FloatClose onClick={() => setOpen(false)} label={t("close")} /></div>
        <div className="space-y-3 p-5">
          <label className="block text-[13px] font-bold">{t("contact")}<input className={fld} value={n} maxLength={120} onChange={(e) => setN(e.target.value)} /></label>
          <label className="block text-[13px] font-bold">{t("address")}<input className={fld} value={a} maxLength={240} onChange={(e) => setA(e.target.value)} /></label>
          <p className="text-[12.5px] text-[#5b6675]">{t("detailsHint")}</p>
          {err && <p className="text-[13px] font-semibold text-red-600">{err}</p>}
          <button type="button" disabled={busy} onClick={save} className="h-11 w-full rounded-xl bg-[#0b1f3a] text-[14.5px] font-bold text-white disabled:opacity-50">{t("save")}</button>
        </div>
      </FloatModal>
    </>
  );
}

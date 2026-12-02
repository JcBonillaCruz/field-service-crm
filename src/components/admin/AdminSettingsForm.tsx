"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PAID_PLANS, PlatformSettings } from "@/lib/billing";

const input = "h-10 w-full rounded-lg border border-slate-200 px-3 text-[14.5px] outline-none focus:border-[#14a39a]";

export default function AdminSettingsForm({ initial }: { initial: PlatformSettings }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [emails, setEmails] = useState(initial.summary_emails.join(", "));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const card = "rounded-xl border border-slate-200 bg-white p-5";

  async function save() {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...s, summary_emails: emails.split(/[,\s]+/).filter((e) => e.includes("@")) }) }).catch(() => null);
    setBusy(false); setMsg(r?.ok ? t("saved") : t("error"));
    if (r?.ok) router.refresh();
  }

  return (
    <div className="mt-5 grid max-w-[980px] gap-4 lg:grid-cols-2">
      <section className={card}>
        <h2 className="font-semibold text-[#0b1f3a]">{t("pricesTitle")}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {PAID_PLANS.map((k) => (
            <label key={k} className="text-[13px] text-slate-600">{t(`plan.${k}`)}
              <input className={input} inputMode="decimal" value={s.prices[k]} onChange={(e) => setS({ ...s, prices: { ...s.prices, [k]: Number(e.target.value) || 0 } })} />
            </label>
          ))}
        </div>
        <label className="mt-3 block text-[13px] text-slate-600">{t("trialDays")}
          <input className={input} inputMode="numeric" value={s.trial_days} onChange={(e) => setS({ ...s, trial_days: Number(e.target.value) || 0 })} />
        </label>
      </section>

      <section className={card}>
        <h2 className="font-semibold text-[#0b1f3a]">{t("payTitle")}</h2>
        <label className="mt-3 block text-[13px] text-slate-600">{t("payPhone")}<input className={input} value={s.pay_phone} onChange={(e) => setS({ ...s, pay_phone: e.target.value })} /></label>
        <label className="mt-3 block text-[13px] text-slate-600">{t("payMethods")}<input className={input} value={s.pay_methods} onChange={(e) => setS({ ...s, pay_methods: e.target.value })} /></label>
        <label className="mt-3 block text-[13px] text-slate-600">{t("summaryEmails")}<input className={input} value={emails} onChange={(e) => setEmails(e.target.value)} /></label>
      </section>

      <section className={`${card} lg:col-span-2`}>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-5 w-5 accent-[#e8713a]" checked={s.maintenance} onChange={(e) => setS({ ...s, maintenance: e.target.checked })} />
          <span className="font-semibold text-[#0b1f3a]">{t("maintenance")}</span>
        </label>
        <p className="mt-1 text-[13px] text-slate-500">{t("maintenanceHint")}</p>
        <input className={`${input} mt-3`} placeholder={t("maintenanceMsg")} value={s.maintenance_msg ?? ""} onChange={(e) => setS({ ...s, maintenance_msg: e.target.value || null })} />
      </section>

      <div className="flex items-center gap-3 lg:col-span-2">
        <button type="button" onClick={save} disabled={busy} className="whitespace-nowrap rounded-lg bg-[#0f766e] px-5 py-2.5 text-[14.5px] font-semibold text-white hover:bg-[#0c5f59] disabled:opacity-50">{t("save")}</button>
        {msg && <span className="text-[14px] font-medium text-[#0f766e]">{msg}</span>}
      </div>
    </div>
  );
}

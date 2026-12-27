"use client";

import { lockScroll } from "@/lib/use-scroll-lock";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PAID_PLANS, PlatformSettings } from "@/lib/billing";
import AdminIcon from "@/components/admin/AdminIcon";

type S = "plans" | "pay" | "emails" | "scan" | "maint" | "sec";
const MENU: { k: S; icon: string }[] = [
  { k: "plans", icon: "receipt" }, { k: "pay", icon: "cash" }, { k: "emails", icon: "mail" }, { k: "scan", icon: "receipt" }, { k: "maint", icon: "wrench" }, { k: "sec", icon: "users" },
];
const fld = "h-10 w-full rounded-[10px] border border-[#dfe4e9] bg-white px-3 text-[14px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";
const SAVE: Record<string, number> = { quarterly: 3, semiannual: 6, annual: 12 };

// Paso 6.27 · Settings de la plataforma en ventana flotante: menú a la izquierda, contenido a la derecha
export default function SettingsWindow({ initial, admins, env, onClose }: { initial: PlatformSettings; admins: string[]; env: "prod" | "beta"; onClose: () => void }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [sec, setSec] = useState<S>("plans");
  const [s, setS] = useState(initial);
  const [emails, setEmails] = useState(initial.summary_emails.join(", "));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Paso 11.4: uso del escáner este mes
  const [usage, setUsage] = useState<{ total: number; key: boolean; top: { name: string; scans: number }[] } | null>(null);
  useEffect(() => {
    if (sec !== "scan" || usage) return;
    fetch("/api/admin/settings").then((r) => (r.ok ? r.json() : null)).then((j) => j && setUsage(j)).catch(() => null);
  }, [sec, usage]);
  const scanOn = s.scan_enabled !== false;
  const allCap = s.scan_monthly_cap ?? 950;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k); const unlock = lockScroll();
    return () => { window.removeEventListener("keydown", k); unlock(); };
  }, [onClose]);

  async function save() {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...s, summary_emails: emails.split(/[,\s]+/).filter((e) => e.includes("@")) }) }).catch(() => null);
    setBusy(false);
    setMsg(r?.ok ? { ok: true, text: t("saved") } : { ok: false, text: t("error") });
    if (r?.ok) router.refresh();
  }
  const pct = (k: string) => {
    const m = SAVE[k]; if (!m || !s.prices.monthly) return t("x.basePrice");
    const off = Math.round((1 - s.prices[k as keyof typeof s.prices] / (s.prices.monthly * m)) * 100);
    return off > 0 ? t("x.saves", { n: off }) : "—";
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-[#0b1f3a]/30 p-3 pt-10 backdrop-blur-[2px] sm:p-6 sm:pt-16" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex w-full max-w-[1040px] flex-col overflow-hidden rounded-[18px] bg-white shadow-[0_30px_80px_rgba(11,31,58,0.25)] md:min-h-[620px] md:flex-row">
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#e6e9ed] bg-[#f4f6f8] p-3 md:w-[250px] md:flex-col md:border-b-0 md:border-r md:p-4">
          <p className="hidden px-2.5 pb-3 pt-1 text-[16px] font-extrabold text-[#0b1f3a] md:block">{t("x.platformSettings")}</p>
          {MENU.map((m) => (
            <button key={m.k} type="button" onClick={() => setSec(m.k)}
              className={`flex items-center gap-2.5 whitespace-nowrap rounded-[10px] px-3 py-2.5 text-left text-[13.5px] font-semibold transition-colors ${sec === m.k ? "bg-white text-[#0f766e] shadow-[0_1px_2px_rgba(11,31,58,0.06)]" : "text-[#334155] hover:bg-[#eaeef1]"}`}>
              <AdminIcon name={m.icon} size={17} />{t(`x.set.${m.k}`)}
            </button>
          ))}
        </nav>
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-3 border-b border-[#eef1f4] px-6 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-extrabold text-[#0b1f3a]">{t(`x.set.${sec}`)}</h2>
              <p className="text-[12.5px] text-[#5b6675]">{t(`x.setSub.${sec}`)}{env === "beta" ? ` · ${t("x.beta")}` : ""}</p>
            </div>
            <button type="button" onClick={onClose} aria-label={t("x.close")} className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#e1e5ea] text-[#334155] transition-colors hover:rotate-90 hover:border-red-200 hover:text-red-600">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>

          <div className="flex-1 space-y-5 px-6 py-6">
            {sec === "plans" && <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {PAID_PLANS.map((k) => (
                  <div key={k} className="rounded-[14px] border border-[#e6e9ed] p-3.5">
                    <p className="text-[14px] font-bold text-[#0b1f3a]">{t(`plan.${k}`)}</p>
                    <label className="mt-2 flex items-center gap-1.5 text-[13px] text-[#5b6675]">$
                      <input className={fld} inputMode="decimal" aria-label={t(`plan.${k}`)} value={s.prices[k]} onChange={(e) => setS({ ...s, prices: { ...s.prices, [k]: Number(e.target.value) || 0 } })} />
                    </label>
                    <p className="mt-2 text-[12px] font-semibold text-[#0f766e]">{pct(k)}</p>
                  </div>
                ))}
              </div>
              <label className="block max-w-xs text-[12.5px] font-bold text-[#0b1f3a]">{t("trialDays")}
                <input className={`${fld} mt-1.5`} inputMode="numeric" value={s.trial_days} onChange={(e) => setS({ ...s, trial_days: Number(e.target.value) || 0 })} />
              </label>
              {/* Paso 10.4b: plan único con extras y oferta de fundador */}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.includedUsers")}
                  <input className={`${fld} mt-1.5`} inputMode="numeric" value={s.included_users ?? 5} onChange={(e) => setS({ ...s, included_users: Number(e.target.value.replace(/\D/g, "")) || 1 })} /></label>
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.extraUserPrice")}
                  <input className={`${fld} mt-1.5`} inputMode="decimal" value={s.extra_user_price ?? 5} onChange={(e) => setS({ ...s, extra_user_price: Number(e.target.value) || 0 })} /></label>
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.extraCompanyPrice")}
                  <input className={`${fld} mt-1.5`} inputMode="decimal" value={s.extra_company_price ?? 15} onChange={(e) => setS({ ...s, extra_company_price: Number(e.target.value) || 0 })} /></label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.founderPrice")}
                  <input className={`${fld} mt-1.5`} inputMode="decimal" placeholder={t("x.founderOff")} value={s.founder_price ?? ""} onChange={(e) => setS({ ...s, founder_price: e.target.value === "" ? null : Number(e.target.value) || 0 })} /></label>
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.founderLimit")}
                  <input className={`${fld} mt-1.5`} inputMode="numeric" value={s.founder_limit ?? 50} onChange={(e) => setS({ ...s, founder_limit: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></label>
              </div>
              <p className="text-[12.5px] text-[#5b6675]">{t("x.founderHint")}</p>
              <p className="text-[12.5px] text-[#5b6675]">{t("x.lockHint")}</p>
            </>}
            {sec === "pay" && <>
              <label className="block max-w-md text-[12.5px] font-bold text-[#0b1f3a]">{t("payPhone")}<input className={`${fld} mt-1.5`} value={s.pay_phone} onChange={(e) => setS({ ...s, pay_phone: e.target.value })} /></label>
              <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("payMethods")}<input className={`${fld} mt-1.5`} value={s.pay_methods} onChange={(e) => setS({ ...s, pay_methods: e.target.value })} /></label>
              <p className="text-[12.5px] text-[#5b6675]">{t("x.payHint")}</p>
            </>}
            {sec === "emails" && <>
              <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("summaryEmails")}<input className={`${fld} mt-1.5`} value={emails} onChange={(e) => setEmails(e.target.value)} /></label>
              <ul className="space-y-2.5">
                {(["remOwners", "remSummary"] as const).map((k) => (
                  <li key={k} className="flex items-start gap-3 rounded-[12px] border border-[#e6e9ed] px-4 py-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e2f3ef] text-[#0f766e]"><AdminIcon name="check" size={15} strokeWidth={2.2} /></span>
                    <div><p className="text-[13.5px] font-bold text-[#0b1f3a]">{t(`x.${k}`)}</p><p className="text-[12.5px] text-[#5b6675]">{t(`x.${k}Hint`)}</p></div>
                  </li>
                ))}
              </ul>
            </>}
            {sec === "scan" && <>
              <button type="button" onClick={() => setS({ ...s, scan_enabled: !scanOn })}
                className={`flex w-full items-center gap-4 rounded-[12px] border px-4 py-3.5 text-left transition-colors ${scanOn ? "border-[#cfe9e2] bg-[#f6fbfa]" : "border-[#e6e9ed] hover:border-[#cfd6dd]"}`}>
                <span className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${scanOn ? "bg-[#0f766e]" : "bg-[#cbd2da]"}`}><span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-all ${scanOn ? "left-[21px]" : "left-[3px]"}`} /></span>
                <span><b className="block text-[14px] text-[#0b1f3a]">{t("x.scanOn")}</b><span className="text-[12.5px] text-[#5b6675]">{t("x.scanOnHint")}</span></span>
              </button>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.scanAllCap")}
                  <input className={`${fld} mt-1.5`} inputMode="numeric" value={allCap} onChange={(e) => setS({ ...s, scan_monthly_cap: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                  <span className="mt-1 block text-[12px] font-normal text-[#5b6675]">{t("x.scanAllHint")}</span></label>
                <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("x.scanCoCap")}
                  <input className={`${fld} mt-1.5`} inputMode="numeric" value={s.scan_company_cap ?? 100} onChange={(e) => setS({ ...s, scan_company_cap: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                  <span className="mt-1 block text-[12px] font-normal text-[#5b6675]">{t("x.scanCoHint")}</span></label>
              </div>
              <div className="rounded-[14px] border border-[#e6e9ed] p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[13.5px] font-bold text-[#0b1f3a]">{t("x.scanUsage")}</p>
                  <p className="text-[13px] font-semibold tabular-nums text-[#0f766e]">{t("x.scanUsed", { n: usage?.total ?? 0, cap: allCap })}</p>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#eef1f4]">
                  <div className={`h-full rounded-full ${(usage?.total ?? 0) >= allCap * 0.9 ? "bg-red-500" : "bg-[#14a39a]"}`} style={{ width: `${Math.min(100, allCap ? ((usage?.total ?? 0) / allCap) * 100 : 0)}%` }} />
                </div>
                {usage && !usage.key && <p className="mt-3 text-[12.5px] font-semibold text-red-600">{t("x.scanKey")}</p>}
                <p className="mt-4 text-[11.5px] font-bold uppercase tracking-wide text-[#8a94a3]">{t("x.scanTop")}</p>
                {usage?.top.length ? (
                  <ul className="mt-1.5 divide-y divide-[#eef1f4]">
                    {usage.top.map((c) => <li key={c.name} className="flex items-center justify-between py-2 text-[13.5px]"><span className="truncate text-[#0b1f3a]">{c.name}</span><span className="tabular-nums font-semibold text-[#334155]">{c.scans}</span></li>)}
                  </ul>
                ) : <p className="mt-1.5 text-[13px] text-[#5b6675]">{t("x.scanNone")}</p>}
              </div>
            </>}
            {sec === "maint" && <>
              <button type="button" onClick={() => setS({ ...s, maintenance: !s.maintenance })}
                className={`flex w-full items-center gap-4 rounded-[12px] border px-4 py-3.5 text-left transition-colors ${s.maintenance ? "border-[#f3d2c1] bg-[#fff8f4]" : "border-[#e6e9ed] hover:border-[#cfd6dd]"}`}>
                <span className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${s.maintenance ? "bg-[#e8713a]" : "bg-[#cbd2da]"}`}><span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-all ${s.maintenance ? "left-[21px]" : "left-[3px]"}`} /></span>
                <span><b className="block text-[14px] text-[#0b1f3a]">{t("maintenance")}</b><span className="text-[12.5px] text-[#5b6675]">{t("maintenanceHint")}</span></span>
              </button>
              <label className="block text-[12.5px] font-bold text-[#0b1f3a]">{t("maintenanceMsg")}<input className={`${fld} mt-1.5`} value={s.maintenance_msg ?? ""} onChange={(e) => setS({ ...s, maintenance_msg: e.target.value || null })} /></label>
            </>}
            {sec === "sec" && <>
              <ul className="space-y-2.5">
                {admins.map((a) => (
                  <li key={a} className="flex items-center gap-3 rounded-[12px] border border-[#e6e9ed] px-4 py-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0f766e] text-[12px] font-bold text-white">{a.charAt(0).toUpperCase()}</span>
                    <div className="min-w-0 flex-1"><p className="truncate text-[13.5px] font-bold text-[#0b1f3a]">{a}</p><p className="text-[12px] text-[#5b6675]">{t("x.adminCode")}</p></div>
                    <span className="rounded-full bg-[#e2f3ef] px-2.5 py-1 text-[11.5px] font-bold text-[#0f766e]">Super admin</span>
                  </li>
                ))}
              </ul>
              <p className="text-[12.5px] text-[#5b6675]">{t("x.adminsHint")}</p>
            </>}
          </div>

          {sec !== "sec" && (
            <div className="flex items-center justify-end gap-3 border-t border-[#eef1f4] bg-[#fafbfc] px-6 py-4">
              {msg && <span className={`mr-auto text-[13.5px] font-semibold ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.text}</span>}
              <button type="button" onClick={onClose} className="rounded-[10px] border border-[#e1e5ea] bg-white px-4 py-2.5 text-[13.5px] font-semibold text-[#0b1f3a] hover:bg-[#f6f7f9]">{t("x.cancel")}</button>
              <button type="button" onClick={save} disabled={busy} className="whitespace-nowrap rounded-[10px] bg-[#0b1f3a] px-5 py-2.5 text-[13.5px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#152b4d] disabled:opacity-50">{t("save")}</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

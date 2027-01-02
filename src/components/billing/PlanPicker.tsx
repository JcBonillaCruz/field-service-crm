"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PAID_PLANS, PLAN_MONTHS } from "@/lib/billing";
import CardForm from "@/components/sales/CardForm";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

type Plan = (typeof PAID_PLANS)[number];
export type PickerQuote = { base: number; months: number };
export type PickerData = {
  quotes: Record<Plan, PickerQuote>; monthlyRef: number; included: number; extraUserMonthly: number; extraUsers: number;
  extraCompany: boolean; custom: boolean; founder: { price: number; left: number } | null; firstCharge: string | null;
  current: Plan | null; mode: "new" | "change";
  companyId?: string; rises?: { name: string; price: number; plan: Plan } | null; main?: { id: string; name: string; brand: string; last4: string } | null; // tarjeta de la compañía principal
};

export type PayForm = { clientSecret: string; publishableKey: string; version: string };
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// Paso 10.4b · "Elige tu plan": un solo plan todo incluido, cada cuánto pagar, extras y resumen (ventana flotante)
export default function PlanPicker({ open, onClose, data }: { open: boolean; onClose: () => void; data: PickerData }) {
  const t = useTranslations("billingPage");
  const locale = useLocale();
  const router = useRouter();
  const [sel, setSel] = useState<Plan | "founder">(data.current ?? (data.extraCompany ? "monthly" : "annual"));
  const [users, setUsers] = useState(data.extraUsers);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [today, setToday] = useState<string | null>(null); // total de hoy con código de promoción
  const [saved, setSaved] = useState(Boolean(data.main)); // pagar con la tarjeta de la principal
  const [form, setForm] = useState<PayForm | null>(null); // la tarjeta se pone aquí mismo, sin salir de BrightPro
  const months = sel === "founder" ? 0 : PLAN_MONTHS[sel];
  const base = sel === "founder" ? data.founder?.price ?? 0 : data.quotes[sel].base;
  const extras = sel === "founder" ? 0 : users * data.extraUserMonthly * months;
  const total = base + extras;
  const first = data.firstCharge ? new Date(data.firstCharge).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : null;

  async function go(embedded = true) {
    setBusy(true); setErr(null);
    const call = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId: data.companyId, ...(body as object) }) })
      .then(async (r) => ({ ok: r.ok, j: (await r.json().catch(() => ({}))) as Partial<PayForm> & { url?: string; error?: string } })).catch(() => ({ ok: false, j: { error: t("error") } as Partial<PayForm> & { url?: string; error?: string } }));
    let r;
    if (sel === "founder") r = await call("/api/billing/manage", { action: "founder", embedded });
    else if (data.mode === "new") r = await call("/api/billing/subscribe", saved && data.main ? { plan: sel, extraUsers: users, mainId: data.main.id } : { plan: sel, extraUsers: users, embedded });
    else {
      if (users !== data.extraUsers) { const x = await call("/api/billing/manage", { action: "extras", users }); if (!x.ok) { setErr(x.j.error || t("error")); setBusy(false); return; } }
      r = sel === data.current ? { ok: true, j: {} } : await call("/api/billing/manage", { action: "change", plan: sel });
    }
    if (r.ok && r.j.clientSecret) { setToday(null); setForm(r.j as PayForm); setBusy(false); return; }
    if (r.ok && r.j.url) { window.location.href = r.j.url; return; }
    setBusy(false);
    if (!r.ok) { setErr(r.j.error || t("error")); return; }
    onClose(); router.refresh();
  }

  const opt = (on: boolean) => `flex w-full items-center gap-3 rounded-[14px] border bg-white px-3.5 py-3 text-left transition-all ${on ? "border-[#14a39a] shadow-[0_6px_18px_rgba(15,118,110,0.12)] ring-1 ring-[#14a39a]" : "border-[#e2e6ea] hover:border-[#c9d3da]"}`;
  const dot = (on: boolean) => `flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${on ? "bg-[#0f766e]" : "border-2 border-[#cbd3da]"}`;
  const features = ["fCompany", "fUsers", "fJobs", "fSales", "fInventory", "fBooking", "fMoney", "fModule", "fLang"] as const;

  if (form) {
    const later = sel !== "founder" && first;
    return (
      <FloatModal open={open} onClose={onClose} label={t("payTitle")} width={860}>
        <div className="flex items-center justify-between border-b border-[#eef1f4] px-5 py-4">
          <h2 className="text-[18px] font-extrabold text-[#0b1f3a]">{t("payTitle")}</h2>
          <FloatClose onClick={onClose} label={t("close")} />
        </div>
        <div className="grid min-h-0 flex-1 overflow-y-auto overscroll-contain lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <div className="space-y-2.5 border-b border-[#eef1f4] bg-[#fbfcfd] p-5 lg:border-b-0 lg:border-r">
            <p className="text-[15px] font-extrabold text-[#0b1f3a]">BrightPro · {sel === "founder" ? t("founder") : t(`p.${sel}`)}</p>
            <p className="text-[28px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">{money(total)}<span className="ml-1.5 text-[13px] font-semibold text-[#5b6675]">{sel === "founder" ? t("onePayment") : t(`per.${sel}`)}</span></p>
            <div className="space-y-1.5 border-t border-[#e6e9ed] pt-3 text-[13.5px] text-[#0b1f3a]">
              <div className="flex justify-between"><span>{sel === "founder" ? t("founder") : t(`p.${sel}`)}</span><b>{money(base)}</b></div>
              {extras > 0 && <div className="flex justify-between text-[#5b6675]"><span>{t("extraUsersLine", { n: users })}</span><b>{money(extras)}</b></div>}
              <div className="flex justify-between border-t border-[#e6e9ed] pt-2 text-[15px]"><b>{t("payToday")}</b><b>{today ?? money(later ? 0 : total)}</b></div>
            </div>
            {later && <p className="text-[12.5px] text-[#5b6675]">{t("firstChargeOn", { d: first })}</p>}
          </div>
          <div className="p-5">
            <CardForm own onTotal={setToday} promo={sel !== "founder"} clientSecret={form.clientSecret} publishableKey={form.publishableKey} version={form.version} needEmail={false} brand="#0f766e"
              amount={money(total)} payLabel={later ? t("activatePlan") : undefined} company="BrightPro" logo={null} lang={locale === "es" ? "es" : "en"}
              onBack={() => setForm(null)} onFail={() => { setForm(null); go(false); }} />
          </div>
        </div>
      </FloatModal>
    );
  }

  return (
    <FloatModal open={open} onClose={onClose} label={t("chooseTitle")} width={1080}>
      <div className="flex items-center justify-between border-b border-[#eef1f4] px-5 py-4">
        <h2 className="text-[18px] font-extrabold text-[#0b1f3a]">{t("chooseTitle")}</h2>
        <FloatClose onClick={onClose} label={t("close")} />
      </div>
      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)_minmax(0,300px)]">
        <div className="space-y-3 border-b border-[#eef1f4] p-5 lg:border-b-0 lg:border-r">
          <div className="rounded-[14px] border border-[#e6e9ed] p-4">
            <div className="flex items-center justify-between"><p className="text-[15px] font-extrabold">BrightPro</p><span className="rounded-full bg-[#e9f7f4] px-2.5 py-1 text-[11.5px] font-bold text-[#0f766e]">{t("allIncluded")}</span></div>
            <ul className="mt-3 space-y-2 text-[13px]">
              {features.map((f) => (
                <li key={f} className="flex items-start gap-2"><svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="#0f766e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
                  <span>{f === "fUsers" ? t(f, { n: data.included }) : t(f)}</span></li>
              ))}
            </ul>
          </div>
          <p className="text-[12px] text-[#5b6675]">{t("noAppFree")}</p>
        </div>

        <div className="space-y-2.5 bg-[#fbfcfd] p-5">
          <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#5b6675]">{t("howOften")}</p>
          {data.extraCompany && <p className="rounded-lg bg-[#e9f7f4] px-3 py-2 text-[12.5px] font-semibold text-[#0f766e]">{t("extraCompanyNote")}</p>}
          {data.custom && <p className="rounded-lg bg-[#fff7ed] px-3 py-2 text-[12.5px] font-semibold text-[#c2410c]">{t("customNote")}</p>}
          {PAID_PLANS.map((k) => {
            const q = data.quotes[k]; const on = sel === k;
            const save = k === "monthly" || !data.quotes.monthly.base ? 0 : Math.round((1 - q.base / (data.quotes.monthly.base * q.months)) * 100);
            return (
              <button key={k} type="button" onClick={() => setSel(k)} className={opt(on)}>
                <span className={dot(on)}>{on && <span className="h-2 w-2 rounded-full bg-white" />}</span>
                <span className="min-w-0 flex-1"><b className="block text-[14.5px]">{t(`p.${k}`)}{data.current === k && <span className="ml-2 text-[11.5px] font-bold text-[#0f766e]">{t("yourPlan")}</span>}</b>
                  <span className="block text-[12px] text-[#5b6675]">{q.months > 1 ? t("perMonthIs", { v: money(Math.round((q.base / q.months) * 100) / 100) }) : t("renewsMonthly")}</span></span>
                {save > 0 && <span className="whitespace-nowrap rounded-full bg-[#e9f7f4] px-2 py-0.5 text-[11px] font-extrabold text-[#0f766e]">{t("save", { n: save })}</span>}
                <span className="min-w-[88px] text-right"><b className="block text-[18px]">{money(q.base)}</b><span className="block text-[11.5px] text-[#5b6675]">{t(`per.${k}`)}</span></span>
              </button>
            );
          })}
          {data.founder && data.mode === "new" && (
            <button type="button" onClick={() => setSel("founder")} className={opt(sel === "founder")}>
              <span className={dot(sel === "founder")}>{sel === "founder" && <span className="h-2 w-2 rounded-full bg-white" />}</span>
              <span className="min-w-0 flex-1"><b className="block text-[14.5px]">{t("founder")}</b><span className="block text-[12px] text-[#5b6675]">{t("founderLeft", { n: data.founder.left })}</span></span>
              <span className="whitespace-nowrap rounded-full bg-[#fdeee6] px-2 py-0.5 text-[11px] font-extrabold text-[#c2410c]">{t("offer")}</span>
              <span className="min-w-[88px] text-right"><b className="block text-[18px]">{money(data.founder.price)}</b><span className="block text-[11.5px] text-[#5b6675]">{t("onePayment")}</span></span>
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-[#eef1f4] p-5 lg:border-l lg:border-t-0">
          {sel !== "founder" && <>
            <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#5b6675]">{t("extras")}</p>
            <div className="flex items-center gap-3 rounded-[12px] border border-[#e6e9ed] px-3.5 py-3">
              <span className="min-w-0 flex-1"><b className="block text-[13.5px]">{t("extraUser")}</b><span className="text-[12px] text-[#5b6675]">{t("extraUserEach", { v: money(data.extraUserMonthly) })}</span></span>
              <span className="flex items-center gap-2">
                <button type="button" aria-label={t("less")} disabled={users <= 0} onClick={() => setUsers(Math.max(0, users - 1))} className="h-8 w-8 rounded-lg border border-[#dfe4e8] text-[16px] disabled:opacity-40">−</button>
                <input aria-label={t("extraUser")} inputMode="numeric" value={users} onChange={(e) => setUsers(Math.min(500, Number(e.target.value.replace(/\D/g, "")) || 0))} className="h-8 w-11 rounded-lg border border-[#dfe4e8] text-center text-[14px] font-bold" />
                <button type="button" aria-label={t("more")} onClick={() => setUsers(Math.min(500, users + 1))} className="h-8 w-8 rounded-lg border border-[#dfe4e8] text-[16px]">+</button>
              </span>
            </div>
            <p className="text-[12px] text-[#5b6675]">{t("usersTotal", { n: data.included + users })}</p>
          </>}
          <div className="mt-auto space-y-2 border-t border-[#eef1f4] pt-4">
            <div className="flex justify-between text-[13.5px]"><span>{sel === "founder" ? t("founder") : t(`p.${sel}`)}</span><b>{money(base)}</b></div>
            {extras > 0 && <div className="flex justify-between text-[13px] text-[#5b6675]"><span>{t("extraUsersLine", { n: users })}</span><b>{money(extras)}</b></div>}
            <div className="flex justify-between text-[15px]"><b>{t("total")}</b><b>{money(total)}</b></div>
            {data.mode === "new" && sel !== "founder" && first && <p className="text-[12.5px] text-[#5b6675]">{t("firstChargeOn", { d: first })}</p>}
            {data.mode === "change" && sel !== data.current && sel !== "founder" && <p className="text-[12.5px] text-[#5b6675]">{t("changeNote")}</p>}
            {data.mode === "new" && sel !== "founder" && data.main && (
              <div className="rounded-xl border border-[#e6e9ed] px-3.5 py-3 text-[13px]">
                <p className="font-bold text-[#0b1f3a]">{saved ? `${data.main.brand.replace(/^\w/, (c) => c.toUpperCase())} •••• ${data.main.last4}` : t("otherCard")}</p>
                <p className="text-[#5b6675]">{saved ? t("mainCard", { c: data.main.name }) : t("otherCardHint")}</p>
                <button type="button" onClick={() => { setSaved(!saved); setErr(null); }} className="mt-1 font-bold text-[#0f766e] hover:underline">{saved ? t("useOther") : t("useMain", { c: data.main.name })}</button>
              </div>
            )}
            {err && <p role="alert" className="break-words text-[12.5px] font-semibold text-red-600">{err}</p>}
            <button type="button" disabled={busy || (data.mode === "change" && sel === data.current && users === data.extraUsers)} onClick={() => go()}
              className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0b1f3a] text-[15px] font-extrabold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-50">
              {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
              {data.mode === "change" ? t("saveChange") : saved && data.main && sel !== "founder" ? t(first ? "activateLater" : "payNow", { v: money(total) }) : t("continuePay")}
            </button>
            <p className="text-center text-[11.5px] text-[#5b6675]">{t("secure")}</p>
          </div>
        </div>
      </div>
    </FloatModal>
  );
}

// Botón que abre el selector (lo usan Facturación y la pantalla de cuenta bloqueada)
export function PlanPickerButton({ data, label, className }: { data: PickerData; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? "whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#152b4d]"}>{label}</button>
      {open && <PlanPicker open onClose={() => setOpen(false)} data={data} />}
    </>
  );
}


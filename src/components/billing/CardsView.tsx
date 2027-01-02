"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import CardForm from "@/components/sales/CardForm";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import type { PayForm } from "@/components/billing/PlanPicker";
import { askConfirm } from "@/lib/confirm";
import type { BillCard } from "@/lib/bp-billing";

async function post(body: unknown) {
  const r = await fetch("/api/billing/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = (r ? await r.json().catch(() => ({})) : {}) as Partial<PayForm> & { error?: string; url?: string };
  return { ok: Boolean(r?.ok), ...j };
}
const BRAND: Record<string, string> = { visa: "#1a2a6c", mastercard: "#c2410c", amex: "#2563eb", discover: "#b45309" };

// Paso 10.4b · Formas de pago: tarjetas guardadas en Stripe (BrightPro nunca ve el número completo)
export default function CardsView({ cards, renewal }: { cards: BillCard[]; renewal: string | null }) {
  const t = useTranslations("billingPage");
  const locale = useLocale();
  const [form, setForm] = useState<PayForm | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run(key: string, body: Record<string, unknown>) {
    setBusy(key); setErr(null);
    const r = await post(body);
    if (r.ok && r.clientSecret) { setForm(r as PayForm); setBusy(null); return; }
    if (r.ok && r.url) { window.location.href = r.url; return; }
    setBusy(null);
    if (!r.ok) setErr(r.error || t("error")); else router.refresh();
  }
  async function remove(c: BillCard) {
    if (!(await askConfirm({ title: t("removeTitle", { c: `•••• ${c.last4}` }), message: t("removeMsg"), confirmLabel: t("remove"), tone: "danger" }))) return;
    run(c.id, { action: "remove-card", pm: c.id });
  }
  return (
    <>
      {form && (
        <FloatModal open onClose={() => setForm(null)} label={t("addMethod")} width={520}>
          <div className="flex items-center justify-between border-b border-[#eef1f4] px-5 py-4">
            <h2 className="text-[18px] font-extrabold text-[#0b1f3a]">{t("addMethod")}</h2>
            <FloatClose onClick={() => setForm(null)} label={t("close")} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
            <CardForm own clientSecret={form.clientSecret} publishableKey={form.publishableKey} version={form.version} needEmail={false} brand="#0f766e" amount="" payLabel={t("saveCard")}
              company="BrightPro" logo={null} lang={locale === "es" ? "es" : "en"} onBack={() => setForm(null)} onFail={() => { setForm(null); run("add", { action: "add-card" }); }} />
          </div>
        </FloatModal>
      )}
      <section className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-[#e6e9ed] bg-white px-5 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e9f7f4]"><svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="#0f766e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg></span>
        <p className="min-w-[180px] flex-1 text-[14.5px]">{t.rich("activeN", { n: cards.length, b: (x) => <b>{x}</b> })}</p>
        <button type="button" disabled={busy !== null} onClick={() => run("add", { action: "add-card", embedded: true })}
          className="flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#152b4d] disabled:opacity-60">
          {busy === "add" && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}+ {t("addMethod")}</button>
      </section>
      {err && <p className="text-[13.5px] font-semibold text-red-600">{err}</p>}
      <section className="overflow-hidden rounded-2xl border border-[#e6e9ed] bg-white">
        <h2 className="px-5 py-4 text-[15px] font-extrabold text-[#0b1f3a]">{t("methodsList")}</h2>
        {cards.length === 0 ? <p className="border-t border-[#f1f3f5] px-5 py-8 text-center text-[14px] text-[#5b6675]">{t("noCards")}</p> : cards.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3.5 border-t border-[#f1f3f5] px-5 py-4">
            <span className="flex h-[34px] w-[52px] shrink-0 items-center justify-center rounded-[7px] text-[10.5px] font-extrabold italic text-white" style={{ background: BRAND[c.brand] ?? "#334155" }}>{c.brand.toUpperCase().slice(0, 4)}</span>
            <div className="min-w-[180px] flex-1">
              <p className="text-[15px] font-extrabold text-[#0b1f3a]">{c.brand.replace(/^\w/, (x) => x.toUpperCase())} •••• {c.last4}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-[#5b6675]">{t("expires", { d: c.exp })}
                {c.isDefault && <span className="rounded-full bg-[#e9f7f4] px-2 py-0.5 text-[10.5px] font-extrabold tracking-[0.04em] text-[#0f766e]">{t("defaultBadge")}</span>}</p>
              {c.expiresBeforeRenewal && c.isDefault && renewal && <p className="mt-2 text-[13px] font-medium text-[#92400e]">{t("expiresWarn", { d: renewal })}</p>}
            </div>
            <div className="flex gap-2">
              {!c.isDefault && <button type="button" disabled={busy !== null} onClick={() => run(c.id, { action: "default-card", pm: c.id })} className="whitespace-nowrap rounded-[9px] border border-[#dfe4e8] px-3 py-2 text-[13px] font-bold text-[#0b1f3a] hover:border-[#14a39a] disabled:opacity-50">{t("makeDefault")}</button>}
              <button type="button" disabled={busy !== null} onClick={() => remove(c)} className="whitespace-nowrap rounded-[9px] border border-[#dfe4e8] px-3 py-2 text-[13px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">{t("remove")}</button>
            </div>
          </div>
        ))}
      </section>
      <p className="text-[13px] text-[#5b6675]">{t("stripeSafe")}</p>
    </>
  );
}

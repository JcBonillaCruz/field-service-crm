"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PAID_PLANS, PLAN_MONTHS, Prices } from "@/lib/billing";

type Paid = (typeof PAID_PLANS)[number];
const input = "h-10 w-full rounded-lg border border-slate-200 px-3 text-[14.5px] outline-none focus:border-[#14a39a]";
const btn = "whitespace-nowrap rounded-lg px-4 py-2 text-[14px] font-semibold disabled:opacity-50";

// Paso 6.25: registrar pago (+1/+3/+6/+12 meses), fijar fecha de prueba/beta, pausar y notas
export default function CompanyActions({ id, plan, suspended, founder, notes, prices }: { id: string; plan: string | null; suspended: boolean; founder: boolean; notes: string | null; prices: Prices }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [tab, setTab] = useState<"pay" | "date" | "more">("pay");
  const [k, setK] = useState<Paid>("monthly");
  const [amount, setAmount] = useState(String(prices.monthly));
  const [method, setMethod] = useState("Zelle");
  const [note, setNote] = useState("");
  const [day, setDay] = useState("");
  const [dPlan, setDPlan] = useState<"trial" | "beta" | "courtesy">(plan === "beta" ? "beta" : "trial");
  const [txt, setTxt] = useState(notes ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(body: Record<string, unknown>) {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/company", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    setMsg(r?.ok ? { ok: true, text: t("saved") } : { ok: false, text: j.error || t("error") });
    if (r?.ok) { setNote(""); router.refresh(); }
  }

  const tabs = [["pay", t("tabPay")], ["date", t("tabDate")], ["more", t("tabMore")]] as const;
  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
      <div className="flex gap-1.5">
        {tabs.map(([v, l]) => <button key={v} type="button" onClick={() => setTab(v)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[13.5px] font-medium ${tab === v ? "bg-[#0b1f3a] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</button>)}
      </div>

      {tab === "pay" && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PAID_PLANS.map((p) => (
              <button key={p} type="button" onClick={() => { setK(p); setAmount(String(prices[p])); }}
                className={`rounded-lg border px-3 py-2 text-left ${k === p ? "border-[#14a39a] bg-[#e9f7f4]" : "border-slate-200 hover:border-slate-300"}`}>
                <span className="block text-[13.5px] font-semibold text-[#0b1f3a]">+{PLAN_MONTHS[p]} {t(PLAN_MONTHS[p] === 1 ? "month" : "months")}</span>
                <span className="text-[13px] text-slate-500">${prices[p]}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-[13px] text-slate-600">{t("amount")}<input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="text-[13px] text-slate-600">{t("method")}
              <select className={input} value={method} onChange={(e) => setMethod(e.target.value)}>
                {["Zelle", "Cel", "Cash", "Check"].map((m) => <option key={m} value={m}>{t(`m.${m}`)}</option>)}
              </select>
            </label>
            <label className="text-[13px] text-slate-600">{t("note")}<input className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePh")} /></label>
          </div>
          <button type="button" disabled={busy || !(Number(amount) >= 0)} onClick={() => send({ action: "pay", months: PLAN_MONTHS[k], plan: k, amount: Number(amount), method, note })} className={`${btn} bg-[#0f766e] text-white hover:bg-[#0c5f59]`}>{t("registerPay")}</button>
          <p className="text-[12.5px] text-slate-500">{t("payHint")}</p>
        </div>
      )}

      {tab === "date" && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[13px] text-slate-600">{t("type")}
              <select className={input} value={dPlan} onChange={(e) => setDPlan(e.target.value as typeof dPlan)}>
                <option value="trial">{t("plan.trial")}</option><option value="beta">{t("plan.beta")}</option><option value="courtesy">{t("plan.courtesy")}</option>
              </select>
            </label>
            {dPlan !== "courtesy" && <label className="text-[13px] text-slate-600">{t("lastDayInput")}<input type="date" className={input} value={day} onChange={(e) => setDay(e.target.value)} /></label>}
          </div>
          <button type="button" disabled={busy || (dPlan !== "courtesy" && !day)} onClick={() => send({ action: "date", plan: dPlan, day: dPlan === "courtesy" ? "2099-12-31" : day })} className={`${btn} bg-[#0b1f3a] text-white hover:bg-[#16325a]`}>{t("saveDate")}</button>
          <p className="text-[12.5px] text-slate-500">{t("dateHint")}</p>
        </div>
      )}

      {tab === "more" && (
        <div className="mt-4 space-y-3">
          <label className="block text-[13px] text-slate-600">{t("notes")}<textarea rows={3} className={`${input} h-auto py-2`} value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => send({ action: "notes", notes: txt })} className={`${btn} border border-slate-200 text-[#0b1f3a] hover:border-slate-300`}>{t("saveNotes")}</button>
            <button type="button" disabled={busy} onClick={() => send({ action: "founder", founder: !founder })} className={`${btn} border border-slate-200 text-[#0b1f3a] hover:border-slate-300`}>{founder ? t("unFounder") : t("setFounder")}</button>
            <button type="button" disabled={busy} onClick={() => { if (suspended || confirm(t("confirmPause"))) send({ action: "suspend", suspended: !suspended }); }} className={`${btn} ${suspended ? "bg-[#0f766e] text-white" : "border border-red-200 text-red-700 hover:bg-red-50"}`}>{suspended ? t("reactivate") : t("pause")}</button>
          </div>
        </div>
      )}
      {msg && <p className={`mt-3 text-[14px] font-medium ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}

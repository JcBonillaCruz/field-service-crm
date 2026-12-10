"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PAID_PLANS, PLAN_MONTHS, Prices } from "@/lib/billing";
import AdminIcon from "@/components/admin/AdminIcon";

type Paid = (typeof PAID_PLANS)[number];
const input = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[14.5px] outline-none focus:border-[#14a39a]";
const ghost = "flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] font-semibold text-[#0b1f3a] transition-all hover:-translate-y-px hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-50";
const primary = "flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0f766e] px-4 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-50";

function useSend(id: string) {
  const router = useRouter();
  const t = useTranslations("admin");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send(body: Record<string, unknown>, url = "/api/admin/company") {
    setBusy(true); setMsg(null);
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    setMsg(r?.ok ? { ok: true, text: j.message || t("saved") } : { ok: false, text: j.error || t("error") });
    if (r?.ok) router.refresh();
    return Boolean(r?.ok);
  }
  const note = msg && <p className={`mt-3 flex items-center gap-1.5 text-[13.5px] font-medium ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.ok && <AdminIcon name="check" size={15} />}{msg.text}</p>;
  return { busy, send, note };
}

// ---------- Tiempo de acceso y pagos ----------
export function AccessActions({ id, lifetime, prices }: { id: string; lifetime: boolean; prices: Prices }) {
  const t = useTranslations("admin");
  const { busy, send, note } = useSend(id);
  const [mode, setMode] = useState<"time" | "pay">("time");
  const [day, setDay] = useState("");
  const [k, setK] = useState<Paid>("monthly");
  const [amount, setAmount] = useState(String(prices.monthly));
  const [method, setMethod] = useState("Zelle");
  const [ref, setRef] = useState("");

  return (
    <div>
      <div className="inline-flex rounded-xl bg-slate-100 p-1">
        {(["time", "pay"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[13.5px] font-semibold ${mode === m ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500"}`}>
            <AdminIcon name={m === "time" ? "calendar" : "cash"} size={16} />{t(m === "time" ? "giveTime" : "registerPay")}
          </button>
        ))}
      </div>

      {mode === "time" ? (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {[7, 14, 30].map((d) => <button key={d} type="button" disabled={busy} onClick={() => send({ action: "days", days: d })} className={ghost}><AdminIcon name="plus" size={15} />{t("plusDays", { n: d })}</button>)}
          </div>
          <div className="space-y-2">
            <label className="block text-[12.5px] font-medium text-slate-500">{t("lastDayInput")}
              <input type="date" className={`${input} mt-1`} value={day} onChange={(e) => setDay(e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy || !day} onClick={() => send({ action: "date", plan: "beta", day })} className={ghost}>{t("setBeta")}</button>
              <button type="button" disabled={busy || !day} onClick={() => send({ action: "date", plan: "trial", day })} className={ghost}>{t("setTrial")}</button>
            </div>
          </div>
          {lifetime
            ? <p className="flex items-center gap-2 rounded-xl bg-[#e9f7f4] px-3.5 py-2.5 text-[14px] font-medium text-[#0f766e]"><AdminIcon name="infinity" size={18} />{t("isLifetime")}</p>
            : <button type="button" disabled={busy} onClick={() => { if (confirm(t("confirmLifetime"))) send({ action: "lifetime" }); }} className={`${ghost} w-full border-[#bfe6dc] bg-[#f3fbf8] text-[#0f766e]`}><AdminIcon name="infinity" size={18} />{t("makeLifetime")}</button>}
          <p className="text-[12.5px] text-slate-500">{t("timeHint")}</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PAID_PLANS.map((p) => (
              <button key={p} type="button" onClick={() => { setK(p); setAmount(String(prices[p])); }}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${k === p ? "border-[#14a39a] bg-[#f3fbf8] ring-2 ring-[#14a39a]/15" : "border-slate-200 hover:border-slate-300"}`}>
                <span className="block text-[13.5px] font-semibold">+{PLAN_MONTHS[p]} {t(PLAN_MONTHS[p] === 1 ? "month" : "months")}</span>
                <span className="text-[13px] text-slate-500">${prices[p]}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-[13px] text-slate-600">{t("amount")}<input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <div className="text-[13px] text-slate-600">{t("method")}
              <span className="mt-1 grid grid-cols-4 gap-1">
                {["Zelle", "Cel", "Cash", "Check"].map((m) => (
                  <button key={m} type="button" onClick={() => setMethod(m)} className={`h-10 truncate rounded-lg border px-1 text-[12.5px] font-semibold ${method === m ? "border-[#14a39a] bg-[#f3fbf8] text-[#0f766e]" : "border-slate-200 bg-white text-slate-600"}`}>{t(`m.${m}`)}</button>
                ))}
              </span>
            </div>
            <label className="text-[13px] text-slate-600">{t("note")}<input className={input} value={ref} onChange={(e) => setRef(e.target.value)} placeholder={t("notePh")} /></label>
          </div>
          <button type="button" disabled={busy || !(Number(amount) >= 0)} onClick={async () => { if (await send({ action: "pay", months: PLAN_MONTHS[k], plan: k, amount: Number(amount), method, note: ref })) setRef(""); }} className={`${primary} w-full`}><AdminIcon name="check" size={16} />{t("registerPay")}</button>
          <p className="text-[12.5px] text-slate-500">{t("payHint")}</p>
        </div>
      )}
      {note}
    </div>
  );
}

// ---------- Contactar: correo y aviso dentro de la app ----------
export function ContactActions({ id }: { id: string }) {
  const t = useTranslations("admin");
  const { busy, send, note } = useSend(id);
  const [open, setOpen] = useState<null | "email" | "app">(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  async function go() {
    const ok = await send({ company: id, title, body, via_app: open === "app", via_email: open === "email" }, "/api/admin/notice");
    if (ok) { setTitle(""); setBody(""); setOpen(null); }
  }
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setOpen(open === "email" ? null : "email")} className={`${ghost} ${open === "email" ? "border-[#14a39a] text-[#0f766e]" : ""}`}><AdminIcon name="mail" size={17} />{t("sendEmail")}</button>
        <button type="button" onClick={() => setOpen(open === "app" ? null : "app")} className={`${ghost} ${open === "app" ? "border-[#14a39a] text-[#0f766e]" : ""}`}><AdminIcon name="bell" size={17} />{t("sendNotice")}</button>
      </div>
      {open && (
        <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
          <input className={input} placeholder={t("msgTitle")} value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea rows={4} className={`${input} h-auto py-2`} placeholder={t("msgBody")} value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-[12.5px] text-slate-500">{open === "app" ? t("noticeHint") : t("emailHint")}</p>
          <button type="button" disabled={busy || !title.trim() || !body.trim()} onClick={go} className={`${primary} w-full`}><AdminIcon name="send" size={16} />{t("send")}</button>
        </div>
      )}
      {note}
    </div>
  );
}

// ---------- Cuenta: módulo, idioma, fundador, notas, pausa ----------
export function AccountActions({ id, industry, language, founder, suspended, notes }: { id: string; industry: string | null; language: string | null; founder: boolean; suspended: boolean; notes: string | null }) {
  const t = useTranslations("admin");
  const { busy, send, note } = useSend(id);
  const [txt, setTxt] = useState(notes ?? "");
  const mods = ["HVAC", "Residential cleaning", "Water damage restoration", "General contractor"];
  const opts = industry && !mods.includes(industry) ? [industry, ...mods] : mods;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[13px] text-slate-600">{t("module")}
          <select className={input} defaultValue={industry ?? ""} disabled={busy} onChange={(e) => send({ action: "industry", industry: e.target.value })}>
            {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        <label className="text-[13px] text-slate-600">{t("ownerLanguage")}
          <select className={input} defaultValue={language === "es" ? "es" : "en"} disabled={busy} onChange={(e) => send({ action: "language", language: e.target.value })}>
            <option value="en">English</option><option value="es">Español</option>
          </select>
        </label>
      </div>
      <label className="block text-[13px] text-slate-600">{t("notes")}
        <textarea rows={3} className={`${input} h-auto py-2`} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => { if (txt !== (notes ?? "")) send({ action: "notes", notes: txt }); }} placeholder={t("notesPh")} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => send({ action: "founder", founder: !founder })} className={ghost}><AdminIcon name="star" size={16} className={founder ? "text-[#e8713a]" : ""} />{founder ? t("unFounder") : t("setFounder")}</button>
        <button type="button" disabled={busy} onClick={() => { if (suspended || confirm(t("confirmPause"))) send({ action: "suspend", suspended: !suspended }); }}
          className={suspended ? primary : `${ghost} hover:border-red-200 hover:bg-red-50 hover:text-red-600`}><AdminIcon name={suspended ? "play" : "pause"} size={16} />{suspended ? t("reactivate") : t("pause")}</button>
      </div>
      {note}
    </div>
  );
}

// ---------- Paso 10.4b · Promoción de esta empresa: usuarios de regalo, precio especial y nota ----------
export function PromoActions({ id, giftUsers, customMonthly, promoNote, included, extraUsers, seats, auto }: {
  id: string; giftUsers: number; customMonthly: number | null; promoNote: string | null; included: number; extraUsers: number; seats: number;
  auto: { on: boolean; plan: string | null; last4: string | null; next: string | null; cancelAtEnd: boolean; failed: boolean } | null;
}) {
  const t = useTranslations("admin");
  const { busy, send, note } = useSend(id);
  const [gift, setGift] = useState(String(giftUsers));
  const [price, setPrice] = useState(customMonthly == null ? "" : String(customMonthly));
  const [txt, setTxt] = useState(promoNote ?? "");
  const limit = included + extraUsers + (Number(gift) || 0);
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-slate-50 px-3.5 py-3 text-[13.5px]">
        <p><b>{t("x.seatsUsed", { n: seats, max: limit })}</b> · {t("x.seatsBreak", { inc: included, extra: extraUsers, gift: Number(gift) || 0 })}</p>
        <p className="mt-1 text-slate-600">{auto ? (auto.failed ? t("x.autoFailed") : auto.cancelAtEnd ? t("x.autoEnds") : t("x.autoOnPlan", { plan: auto.plan ? t(`plan.${auto.plan}`) : "—", card: auto.last4 ? `•••• ${auto.last4}` : "—" })) : t("x.autoNone")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[13px] text-slate-600">{t("x.giftUsers")}
          <input className={input} inputMode="numeric" value={gift} onChange={(e) => setGift(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="text-[13px] text-slate-600">{t("x.customMonthly")}
          <input className={input} inputMode="decimal" placeholder={t("x.normalPrice")} value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} /></label>
      </div>
      <label className="block text-[13px] text-slate-600">{t("x.promoNote")}
        <input className={input} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={t("x.promoNotePh")} maxLength={200} /></label>
      <p className="text-[12.5px] text-slate-500">{t("x.promoHint")}</p>
      <button type="button" disabled={busy} onClick={() => send({ action: "promo", gift_users: Number(gift) || 0, custom_monthly: price === "" ? null : Number(price), promo_note: txt })} className={primary}>{t("save")}</button>
      {note}
    </div>
  );
}

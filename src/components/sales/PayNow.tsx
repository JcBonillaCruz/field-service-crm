"use client";

import { useState } from "react";
import type { DocLang } from "@/lib/doc-lang";
import CardForm from "@/components/sales/CardForm";

// =====================================================================
// Paso 10.2 / 10d · "¿Cómo prefiere pagar?" en el enlace público de la factura.
// El cliente elige con círculos: Tarjeta · Desde su banco · Zelle, cheque o efectivo.
// Las opciones no llevan precio; al elegir una se ve el resumen. Sin tarjeta se muestra el DESCUENTO
// (la factura ya trae el precio normal; nunca se menciona un cargo por tarjeta).
// Paso 10.10: al tocar "Pagar" se abre el formulario de tarjeta aquí mismo, con los colores de la compañía
// (CardForm). Si el servidor no lo puede dar, se va a la página de Stripe como antes.
// =====================================================================
const TX = {
  en: { how: "How would you like to pay?", card: "Card", bank: "Bank account", offline: "Zelle, check or cash",
    cardSub: "Credit or debit · Apple Pay · Google Pay", bankSub: "Clears in about 4 business days", offlineSub: "Pay us directly",
    balance: "Balance due", discount: "Non-card payment discount", toPay: "Total to pay", payCard: "Pay", payBank: "Pay from my bank",
    offlineNone: "Contact us to pay by Zelle, check or cash.", offlineHow: "How to pay us",
    which: "How will you pay?", zelle: "Zelle", check: "Check", cash: "Cash", notify: "Let us know you paid",
    notified: "Thank you! We let the business know. Your invoice will show as paid once they receive your payment.",
    other: "Pay a different amount", full: "Pay the full balance", amount: "Amount to pay", opening: "Opening secure payment…",
    err: "The payment page couldn't open. Try again.", secure: "Secure, encrypted payment" },
  es: { how: "¿Cómo prefiere pagar?", card: "Tarjeta", bank: "Cuenta de banco", offline: "Zelle, cheque o efectivo",
    cardSub: "Crédito o débito · Apple Pay · Google Pay", bankSub: "Se confirma en unos 4 días hábiles", offlineSub: "Pague directo a la empresa",
    balance: "Saldo a pagar", discount: "Descuento por pago sin tarjeta", toPay: "Total a pagar", payCard: "Pagar", payBank: "Pagar desde mi banco",
    offlineNone: "Comuníquese con nosotros para pagar por Zelle, cheque o efectivo.", offlineHow: "Cómo pagarnos",
    which: "¿Cómo va a pagar?", zelle: "Zelle", check: "Cheque", cash: "Efectivo", notify: "Avisar que ya pagué",
    notified: "¡Gracias! Le avisamos a la empresa. Su factura se marcará pagada en cuanto reciban su pago.",
    other: "Pagar otra cantidad", full: "Pagar el saldo completo", amount: "Cantidad a pagar", opening: "Abriendo el pago seguro…",
    err: "No se pudo abrir el pago. Intenta otra vez.", secure: "Pago seguro y cifrado" },
};
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
type M = "card" | "bank" | "offline";

type Form = { clientSecret: string; publishableKey: string; account: string; version: string; email: boolean; amount: number };

export default function PayNow({ token, balance, cashBalance, f = 1, partial, lang = "en", offlineNote = null, brand = "#0f766e", company = "", logo = null }: {
  token: string; balance: number; cashBalance: number; f?: number; partial: boolean; lang?: DocLang; achOk?: boolean; offlineNote?: string | null;
  brand?: string; company?: string; logo?: string | null; // Paso 10.10: colores y logo de la compañía
}) {
  const bp = /^#[0-9a-f]{6}$/i.test(brand) ? brand : "#0f766e";
  const L = TX[lang === "es" ? "es" : "en"];
  const [method, setMethod] = useState<M>("card");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState(false);
  const [amountText, setAmountText] = useState(balance.toFixed(2));
  const [how, setHow] = useState<"zelle" | "check" | "cash">("zelle"); // Paso 10f
  const [told, setTold] = useState(false);
  const [form, setForm] = useState<Form | null>(null); // Paso 10.10
  const shown = custom ? Math.min(Math.max(Number(amountText) || 0, 0), balance) : balance;
  const full = shown >= balance - 0.004;
  const cash = full ? cashBalance : r2(shown / f); // sin tarjeta, con descuento
  const disc = f > 1 ? r2(shown - cash) : 0;
  const toPay = method === "card" ? shown : cash;

  async function go() {
    if (method === "offline" || (custom && !(shown >= 1))) return;
    setBusy(true); setErr("");
    const res = await fetch("/api/stripe/checkout", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, lang, method: "card", amount: custom ? shown : undefined, embedded: true }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.clientSecret && j.publishableKey && j.account) {
      setBusy(false);
      setForm({ clientSecret: j.clientSecret, publishableKey: j.publishableKey, account: j.account, version: j.version || "", email: Boolean(j.email), amount: shown });
      return;
    }
    if (!res.ok || !j.url) { setBusy(false); setErr(j.error || L.err); return; }
    window.location.href = j.url as string;
  }

  // Paso 10.10: si el formulario propio no carga, la página de Stripe (el cliente siempre puede pagar)
  async function hosted() {
    const amt = form?.amount;
    setForm(null); setBusy(true); setErr("");
    const res = await fetch("/api/stripe/checkout", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, lang, method: "card", amount: custom ? amt : undefined }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) { setBusy(false); setErr(j.error || L.err); return; }
    window.location.href = j.url as string;
  }

  // Paso 10f: el cliente avisa que pagó por Zelle, cheque o efectivo (le llega a la oficina con la cantidad)
  async function notify() {
    setBusy(true); setErr("");
    const res = await fetch("/api/stripe/offline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, how }) });
    setBusy(false);
    if (!res.ok) { setErr(L.err); return; }
    setTold(true);
  }

  // Si no hay precio con tarjeta, tarjeta y banco salen juntos en el mismo pago de Stripe
  // Paso 10f: solo Tarjeta (en línea) o Zelle, cheque o efectivo (sin pago con banco)
  const opts: { k: M; label: string; sub: string }[] = [
    { k: "card", label: L.card, sub: L.cardSub },
    { k: "offline", label: L.offline, sub: L.offlineSub },
  ];
  const Row = ({ k, v, red, strong }: { k: string; v: string; red?: boolean; strong?: boolean }) => (
    <div className={`flex items-center justify-between gap-3 ${strong ? "border-t border-slate-200 pt-2 text-[15px] font-semibold text-[#0b1f3a]" : "text-[13.5px] text-slate-600"}`}>
      <span>{k}</span><span className={`tabular-nums ${red ? "text-[#e11d48]" : ""}`}>{v}</span>
    </div>
  );

  if (form) {
    return (
      <div style={{ ["--bp" as string]: bp } as React.CSSProperties}>
        <CardForm clientSecret={form.clientSecret} publishableKey={form.publishableKey} account={form.account} version={form.version} needEmail={!form.email}
          brand={bp} amount={usd(form.amount)} company={company} logo={logo} lang={lang === "es" ? "es" : "en"}
          onBack={() => { setForm(null); setErr(""); }} onFail={hosted} />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0" style={{ ["--bp" as string]: bp } as React.CSSProperties}>
      <p className="mb-2.5 text-[14px] font-semibold text-[#0b1f3a]">{L.how}</p>
      {/* Círculos que se llenan al elegir (compactos, en fila) */}
      <div role="radiogroup" aria-label={L.how} className="flex flex-wrap gap-x-5 gap-y-2">
        {opts.map((o) => {
          const on = method === o.k;
          return (
            <button key={o.k} type="button" role="radio" aria-checked={on} onClick={() => { setMethod(o.k); setErr(""); }}
              className="group inline-flex items-center gap-2 py-1 text-left">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${on ? "border-[var(--bp)] bg-[var(--bp)]" : "border-slate-300 bg-white group-hover:border-[var(--bp)]"}`}>
                {on && <svg viewBox="0 0 12 12" className="h-3 w-3 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2.5 6.2 2.2 2.2 4.8-4.8" /></svg>}
              </span>
              <span className={`text-[14.5px] ${on ? "font-semibold text-[#0b1f3a]" : "text-slate-700"}`}>{o.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[12.5px] text-slate-500">{opts.find((o) => o.k === method)?.sub}</p>

      {/* Resumen de lo que va a pagar */}
      <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-[#f8fafc] p-3.5">
        {method === "card" || disc <= 0 ? (
          <Row k={L.toPay} v={usd(method === "card" ? shown : cash)} strong />
        ) : (
          <>
            <Row k={L.balance} v={usd(shown)} />
            <Row k={L.discount} v={`(-) ${usd(disc)}`} red />
            <Row k={L.toPay} v={usd(cash)} strong />
          </>
        )}
      </div>

      {method === "offline" ? (
        <>
          <div className="mt-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-[12.5px] font-medium text-slate-500">{L.offlineHow}</p>
            <p className="mt-1 whitespace-pre-line text-[14px] text-[#0b1f3a]">{offlineNote?.trim() || L.offlineNone}</p>
          </div>
          {told ? (
            <p className="mt-3 rounded-xl border border-[#bfe7de] bg-[#f0faf7] px-4 py-3 text-[13.5px] text-[#0b5e57]">{L.notified}</p>
          ) : (
            <>
              <p className="mt-3 text-[13px] font-medium text-slate-600">{L.which}</p>
              <div role="radiogroup" aria-label={L.which} className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                {(["zelle", "check", "cash"] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={how === k} onClick={() => setHow(k)} className="group inline-flex items-center gap-2 py-1">
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors ${how === k ? "border-[var(--bp)] bg-[var(--bp)]" : "border-slate-300 bg-white group-hover:border-[var(--bp)]"}`}>
                      {how === k && <svg viewBox="0 0 12 12" className="h-3 w-3 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2.5 6.2 2.2 2.2 4.8-4.8" /></svg>}
                    </span>
                    <span className={`text-[14px] ${how === k ? "font-semibold text-[#0b1f3a]" : "text-slate-700"}`}>{L[k]}</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={notify} disabled={busy}
                className="mt-3 inline-flex h-11 w-full items-center justify-center whitespace-nowrap rounded-lg border border-[var(--bp)] bg-white px-5 text-[15px] font-semibold text-[var(--bp)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-slate-50 disabled:opacity-60">
                {L.notify} · {usd(cash)}
              </button>
            </>
          )}
        </>
      ) : (
        <button type="button" onClick={go} disabled={busy}
          className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--bp)] px-5 text-[15px] font-semibold text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:brightness-95 disabled:opacity-60">
          {busy ? L.opening : method === "bank" ? `${L.payBank} · ${usd(toPay)}` : `${L.payCard} · ${usd(toPay)}`}
        </button>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-slate-500">
        {method !== "offline" ? (
          <span className="inline-flex items-center gap-1">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>{L.secure}
          </span>
        ) : <span />}
        {partial && method !== "offline" && <button type="button" onClick={() => { setCustom((v) => !v); setAmountText(balance.toFixed(2)); }} className="font-medium text-[var(--bp)] hover:underline">{custom ? L.full : L.other}</button>}
      </div>
      {partial && custom && method !== "offline" && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3">
          <label className="text-[12.5px] font-medium text-slate-600" htmlFor="pay-amount">{L.amount}</label>
          <div className="mt-1 flex items-center rounded-lg border border-slate-200 px-3 focus-within:border-[var(--bp)]">
            <span className="text-slate-400">$</span>
            <input id="pay-amount" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.]/g, ""))}
              className="w-full bg-transparent py-2 pl-1 text-[15px] tabular-nums focus:outline-none" />
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[13px] text-red-600">{err}</p>}
    </div>
  );
}

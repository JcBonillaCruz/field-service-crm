"use client";

import { useState } from "react";
import type { DocLang } from "@/lib/doc-lang";
import { cardPrice, cardPriceCopy } from "@/lib/card-price";

// =====================================================================
// Paso 10.2 / 10b · "¿Cómo quiere pagar?" en el enlace público de la factura.
//   Tarjeta (precio con tarjeta si la empresa lo activa) · Banco ACH (precio normal) · Zelle, cheque o efectivo (instrucciones)
// Todo a la vista antes de pagar. Con pago parcial activado, el cliente escribe cuánto abonar.
// =====================================================================
const TX = {
  en: { how: "How would you like to pay?", card: "Card", cardSub: "Credit or debit · Apple Pay · Google Pay", bank: "From your bank (ACH)", bankSub: "Clears in about 4 business days",
    offline: "Zelle, check or cash", offlineSub: "No online payment needed", offlineNone: "Contact us to pay by Zelle, check or cash.", pay: "Pay", payNow: "Pay now",
    other: "Pay a different amount", amount: "Amount to apply to this invoice", full: "Pay full balance", opening: "Opening secure payment…", err: "The payment page couldn't open. Try again.", secure: "Secure payment by Stripe" },
  es: { how: "¿Cómo quiere pagar?", card: "Tarjeta", cardSub: "Crédito o débito · Apple Pay · Google Pay", bank: "Desde su banco (ACH)", bankSub: "Se confirma en unos 4 días hábiles",
    offline: "Zelle, cheque o efectivo", offlineSub: "Sin pago en línea", offlineNone: "Comuníquese con nosotros para pagar por Zelle, cheque o efectivo.", pay: "Pagar", payNow: "Pagar ahora",
    other: "Pagar otra cantidad", amount: "Cantidad a abonar a esta factura", full: "Pagar el saldo completo", opening: "Abriendo el pago seguro…", err: "No se pudo abrir el pago. Intenta otra vez.", secure: "Pago seguro con Stripe" },
};
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PayNow({ token, balance, partial, lang = "en", pct = 0, achOk = false, offlineNote = null }: {
  token: string; balance: number; partial: boolean; lang?: DocLang; pct?: number; achOk?: boolean; offlineNote?: string | null;
}) {
  const L = TX[lang === "es" ? "es" : "en"];
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState(false);
  const [amountText, setAmountText] = useState(balance.toFixed(2));
  const [showOffline, setShowOffline] = useState(false);
  const amount = custom ? Math.min(Math.max(Number(amountText) || 0, 0), balance) : balance;
  const split = pct > 0; // con precio con tarjeta, cada forma de pago tiene su precio
  const copy = cardPriceCopy(lang, amount, pct);

  async function go(method: "card" | "bank" | "any") {
    if (custom && !(amount >= 1)) return;
    setBusy(method); setErr("");
    const res = await fetch("/api/stripe/checkout", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, lang, method, amount: custom ? amount : undefined }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) { setBusy(""); setErr(j.error || L.err); return; }
    window.location.href = j.url as string;
  }

  const Row = ({ icon, title, sub, price, onClick, id, active }: { icon: React.ReactNode; title: string; sub: string; price: string; onClick: () => void; id: string; active?: boolean }) => (
    <button type="button" onClick={onClick} disabled={Boolean(busy)}
      className={`group flex w-full items-center gap-3 rounded-xl border bg-white p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[#0f766e] hover:shadow-sm disabled:opacity-60 ${active ? "border-[#0f766e]" : "border-slate-200"}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#e9f7f4] text-[#0f766e]">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-[#0b1f3a]">{title}</span><span className="block text-[12.5px] text-slate-500">{busy === id ? L.opening : sub}</span></span>
      <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-[#0b1f3a]">{price}</span>
    </button>
  );
  const ic = (d: string) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
  const CARD = "M3 6.5h18v11H3zM3 10h18M7 14.5h3", BANK = "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18", CASH = "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";

  return (
    <div className="w-full">
      <p className="mb-2.5 text-[14px] font-semibold text-[#0b1f3a]">{L.how}</p>
      <div className="space-y-2">
        {split ? (
          <>
            <Row id="card" icon={ic(CARD)} title={L.card} sub={L.cardSub} price={usd(cardPrice(amount, pct))} onClick={() => go("card")} />
            {achOk && <Row id="bank" icon={ic(BANK)} title={L.bank} sub={L.bankSub} price={usd(amount)} onClick={() => go("bank")} />}
          </>
        ) : (
          <Row id="any" icon={ic(CARD)} title={L.payNow} sub={achOk ? `${L.cardSub} · ${L.bank}` : L.cardSub} price={usd(amount)} onClick={() => go("any")} />
        )}
        <Row id="offline" icon={ic(CASH)} title={L.offline} sub={L.offlineSub} price={usd(amount)} onClick={() => setShowOffline((v) => !v)} active={showOffline} />
        {showOffline && (
          <div className="whitespace-pre-line rounded-xl border border-slate-200 bg-[#f8fafc] px-4 py-3 text-[14px] text-[#0b1f3a]">{offlineNote?.trim() || L.offlineNone}</div>
        )}
      </div>
      {split && <p className="mt-2.5 text-[12.5px] leading-snug text-slate-500">{copy.note}</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>{L.secure}
        </span>
        {partial && <button type="button" onClick={() => { setCustom((v) => !v); setAmountText(balance.toFixed(2)); }} className="font-medium text-[#0f766e] hover:underline">{custom ? L.full : L.other}</button>}
      </div>
      {partial && custom && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3">
          <label className="text-[12.5px] font-medium text-slate-600" htmlFor="pay-amount">{L.amount}</label>
          <div className="mt-1 flex items-center rounded-lg border border-slate-200 px-3 focus-within:border-[#0f766e]">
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

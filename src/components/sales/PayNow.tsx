"use client";

import { useState } from "react";
import type { DocLang } from "@/lib/doc-lang";

// =====================================================================
// Paso 10.2 · Botón "Pagar ahora" en el enlace público de la factura.
// Abre el Checkout de Stripe (tarjeta, Apple Pay, Google Pay y banco si la empresa lo permite).
// Con pago parcial activado, el cliente puede escribir cuánto pagar.
// =====================================================================
const TX = {
  en: { pay: "Pay now", other: "Pay another amount", amount: "Amount to pay", full: "Pay full balance", go: "Continue", opening: "Opening secure payment…", err: "The payment page couldn't open. Try again.", secure: "Secure payment by Stripe" },
  es: { pay: "Pagar ahora", other: "Pagar otra cantidad", amount: "Cantidad a pagar", full: "Pagar el saldo completo", go: "Continuar", opening: "Abriendo el pago seguro…", err: "No se pudo abrir el pago. Intenta otra vez.", secure: "Pago seguro con Stripe" },
};

export default function PayNow({ token, balance, partial, lang = "en", big = false }: { token: string; balance: number; partial: boolean; lang?: DocLang; big?: boolean }) {
  const L = TX[lang === "es" ? "es" : "en"];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState(balance.toFixed(2));
  const fmt = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  async function go(withAmount: boolean) {
    setBusy(true); setErr("");
    const res = await fetch("/api/stripe/checkout", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, lang, amount: withAmount ? Number(amount) : undefined }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) { setBusy(false); setErr(j.error || L.err); return; }
    window.location.href = j.url as string;
  }

  const lock = <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>;
  return (
    <div className={big ? "w-full" : ""}>
      <button type="button" onClick={() => go(false)} disabled={busy}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0f766e] font-semibold text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#0b5e57] disabled:opacity-60 ${big ? "h-12 w-full px-5 text-[16px]" : "h-10 px-4 text-sm"}`}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6.5h18v11H3zM3 10h18M7 14.5h3" /></svg>
        {busy ? L.opening : `${L.pay} · ${fmt(balance)}`}
      </button>
      {big && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-slate-500">
          <span className="inline-flex items-center gap-1">{lock}{L.secure}</span>
          {partial && !custom && <button type="button" onClick={() => setCustom(true)} className="font-medium text-[#0f766e] hover:underline">{L.other}</button>}
        </div>
      )}
      {big && partial && custom && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <label className="text-[12.5px] font-medium text-slate-600" htmlFor="pay-amount">{L.amount}</label>
          <div className="mt-1 flex gap-2">
            <div className="flex flex-1 items-center rounded-lg border border-slate-200 px-3 focus-within:border-[#0f766e]">
              <span className="text-slate-400">$</span>
              <input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                className="w-full bg-transparent py-2 pl-1 text-[15px] tabular-nums focus:outline-none" />
            </div>
            <button type="button" onClick={() => go(true)} disabled={busy || !(Number(amount) >= 1)}
              className="h-10 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-sm font-semibold text-white disabled:opacity-50">{L.go}</button>
          </div>
          <button type="button" onClick={() => { setCustom(false); setAmount(balance.toFixed(2)); }} className="mt-2 text-[12.5px] text-slate-500 hover:underline">{L.full}</button>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[13px] text-red-600">{err}</p>}
    </div>
  );
}

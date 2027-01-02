"use client";

import { useEffect, useRef, useState } from "react";

// =====================================================================
// Paso 10.10 · Formulario de tarjeta DENTRO de la factura (/share/[token]).
// El cliente no sale de la página: número de tarjeta, vencimiento, CVC, nombre y dirección,
// con los colores de la compañía. Apple Pay / Google Pay salen solos si el teléfono los tiene.
// Por dentro usa Stripe (Checkout Sessions con ui_mode "elements" en la cuenta de la empresa),
// así que el pago se registra igual que antes (webhook + regreso con ?paid=cs_…).
// Si algo falla al cargar, onFail() regresa a la página de Stripe para que el cliente siempre pueda pagar.
// =====================================================================

type ConfirmResult = { type: "success" } | { type: "error"; error: { message?: string } };
type Session = { total?: { total?: { amount?: unknown } } };
type Actions = { confirm: (o?: { email?: string }) => Promise<ConfirmResult>; getSession?: () => Session; applyPromotionCode?: (c: string) => Promise<{ type?: string; error?: { message?: string } }> };
type El = { mount: (el: HTMLElement) => void; destroy?: () => void; on?: (ev: string, cb: (e: unknown) => void) => void };
type Checkout = {
  createPaymentElement: (o?: Record<string, unknown>) => El;
  createBillingAddressElement: (o?: Record<string, unknown>) => El;
  loadActions: () => Promise<{ type: "success"; actions: Actions } | { type: "error"; error: { message?: string } }>;
};
type StripeJs = { initCheckoutElementsSdk: (o: Record<string, unknown>) => Checkout };
type StripeCtor = (pk: string, o: Record<string, unknown>) => StripeJs;

const TX = {
  en: { title: "Card details", email: "Email for your receipt", pay: "Pay", paying: "Processing…", back: "Back",
    secure: "Secure, encrypted payment", loading: "Loading secure form…", badEmail: "Enter a valid email.", err: "The payment couldn't be completed. Check your card and try again.", to: "Paying" },
  es: { title: "Datos de la tarjeta", email: "Correo para su recibo", pay: "Pagar", paying: "Procesando…", back: "Volver",
    secure: "Pago seguro y cifrado", loading: "Cargando formulario seguro…", badEmail: "Escriba un correo válido.", err: "No se pudo completar el pago. Revise su tarjeta e intente otra vez.", to: "Pago a" },
};

// Stripe.js versionado (debe coincidir con la versión de la API con que se crea la sesión)
let loading: Promise<StripeCtor> | null = null;
function loadStripe(version: string): Promise<StripeCtor> {
  const w = window as unknown as { Stripe?: StripeCtor };
  if (w.Stripe) return Promise.resolve(w.Stripe);
  if (loading) return loading;
  loading = new Promise<StripeCtor>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://js.stripe.com/${version.split(".").pop() || "v3"}/stripe.js`;
    s.async = true;
    s.onload = () => (w.Stripe ? resolve(w.Stripe) : reject(new Error("no Stripe")));
    s.onerror = () => { loading = null; reject(new Error("Stripe.js didn't load")); };
    document.head.appendChild(s);
  });
  return loading;
}

// Cuando quien paga es el usuario de BrightPro (su plan), se le habla de tú
const OWN = {
  en: { ...TX.en, promo: "Promotion code", apply: "Apply", applied: "Code applied", noForm: "The card form didn't load", noFormSub: "Check your internet connection and try again. You can also pay on Stripe's secure page.", back2: "Try again", hosted: "Use Stripe's page" },
  es: { ...TX.es, err: "No se pudo completar el pago. Revisa tu tarjeta e intenta otra vez.", promo: "Código de promoción", apply: "Aplicar", applied: "Código aplicado", noForm: "No cargó el formulario de la tarjeta", noFormSub: "Revisa tu internet e intenta otra vez. También puedes pagar en la página segura de Stripe.", back2: "Intentar otra vez", hosted: "Usar la página de Stripe" },
};

const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#0f766e");

export default function CardForm({ clientSecret, publishableKey, account, version, needEmail, brand, amount, company, logo, lang, onBack, onFail, own = false, payLabel, promo = false, onTotal }: {
  own?: boolean; payLabel?: string; promo?: boolean; onTotal?: (v: string) => void; // pago del plan de BrightPro: sin cuenta conectada, con código de promoción
  clientSecret: string; publishableKey: string; account?: string; version: string; needEmail: boolean;
  brand: string; amount: string; company: string; logo: string | null; lang: "en" | "es"; onBack: () => void; onFail: () => void;
}) {
  const L = own ? OWN[lang] : { ...TX[lang], promo: "", apply: "", applied: "" };
  const [code, setCode] = useState("");
  const [failed, setFailed] = useState(false); // pago del plan: nunca se sale solo a Stripe, se pregunta
  const fail = () => { if (own) setFailed(true); else onFail(); };
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [total, setTotal] = useState(amount);
  const color = hex(brand);
  const payRef = useRef<HTMLDivElement>(null);
  const addrRef = useRef<HTMLDivElement>(null);
  const checkoutRef = useRef<Checkout | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    let alive = true;
    const els: El[] = [];
    (async () => {
      try {
        const Stripe = await loadStripe(version);
        if (!alive) return;
        const stripe = Stripe(publishableKey, { ...(account ? { stripeAccount: account } : {}), locale: lang });
        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret,
          elementsOptions: {
            appearance: {
              theme: "stripe",
              variables: {
                colorPrimary: color, colorText: "#0b1f3a", colorTextSecondary: "#64748b", colorDanger: "#dc2626",
                colorBackground: "#ffffff", borderRadius: "10px", spacingUnit: "4px",
                fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', fontSizeBase: "15px",
              },
              rules: {
                ".Input": { border: "1px solid #e2e8f0", boxShadow: "none", padding: "11px 12px" },
                ".Input:focus": { borderColor: color, boxShadow: `0 0 0 3px ${color}22` },
                ".Label": { fontWeight: "500", color: "#475569" },
                ".Tab": { border: "1px solid #e2e8f0", boxShadow: "none" },
                ".Tab--selected": { borderColor: color, boxShadow: `0 0 0 1px ${color}` },
              },
            },
          },
        });
        checkoutRef.current = checkout;
        const pay = checkout.createPaymentElement({ layout: "tabs", ...(own ? {} : { terms: { card: "never" } }) });
        const addr = checkout.createBillingAddressElement();
        if (payRef.current) pay.mount(payRef.current);
        if (addrRef.current) addr.mount(addrRef.current);
        els.push(pay, addr);
        pay.on?.("ready", () => alive && setReady(true));
        // Por si el evento "ready" no llega, se muestra igual
        setTimeout(() => alive && setReady(true), 2500);
      } catch {
        if (alive) fail();
      }
    })();
    return () => { alive = false; els.forEach((e) => { try { e.destroy?.(); } catch { /* nada */ } }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientSecret]);

  async function pay() {
    const checkout = checkoutRef.current;
    if (!checkout || busy) return;
    if (needEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErr(L.badEmail); return; }
    setBusy(true); setErr("");
    try {
      const r = await checkout.loadActions();
      if (r.type !== "success") throw new Error(r.error?.message);
      const res = await r.actions.confirm(needEmail ? { email: email.trim() } : undefined);
      // Si sale bien, Stripe regresa solo a la factura (?paid=cs_…) y ahí se ve "¡Gracias!"
      if (res.type === "error") { setErr(res.error?.message || L.err); setBusy(false); }
    } catch (e) {
      setErr((e as Error).message || L.err); setBusy(false);
    }
  }

  async function applyCode() {
    const checkout = checkoutRef.current;
    if (!checkout || !code.trim()) return;
    setCodeMsg(null);
    const r = await checkout.loadActions().catch(() => null);
    if (r?.type !== "success" || !r.actions.applyPromotionCode) return;
    const x = await r.actions.applyPromotionCode(code.trim()).catch((e: Error) => ({ type: "error", error: { message: e.message } }));
    if (x.type === "error" || x.error) { setCodeMsg({ ok: false, text: x.error?.message || L.err }); return; }
    const now = r.actions.getSession?.().total?.total?.amount;
    if (typeof now === "string") { setTotal(now); onTotal?.(now); }
    setCodeMsg({ ok: true, text: L.applied }); setCode("");
  }

  if (failed) {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-[15px] font-semibold text-[#0b1f3a]">{OWN[lang].noForm}</p>
        <p className="text-[13.5px] text-slate-600">{OWN[lang].noFormSub}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onBack} className="h-11 rounded-[10px] bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white">{OWN[lang].back2}</button>
          <button type="button" onClick={onFail} className="h-11 rounded-[10px] border border-slate-200 px-4 text-[14px] font-semibold text-[#0b1f3a] hover:bg-slate-50">{OWN[lang].hosted}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      <div className="mb-3 flex items-center gap-3">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={company} className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5" />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[15px] font-semibold text-white" style={{ background: color }}>{(company || "·").trim().charAt(0).toUpperCase()}</span>
        )}
        <div className="min-w-0">
          {!payLabel && <p className="truncate text-[12.5px] text-slate-500">{L.to} {company}</p>}
          <p className="text-[15px] font-semibold text-[#0b1f3a]">{L.title}</p>
        </div>
      </div>

      {!ready && <p className="mb-2 text-[13px] text-slate-500">{L.loading}</p>}
      <div className={ready ? "" : "pointer-events-none opacity-0"}>
        {needEmail && (
          <div className="mb-3">
            <label htmlFor="pay-email" className="mb-1 block text-[13.5px] font-medium text-slate-600">{L.email}</label>
            <input id="pay-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-[10px] border border-slate-200 bg-white px-3 py-[10px] text-[15px] text-[#0b1f3a] outline-none transition-shadow"
              style={{ boxShadow: "none" }} onFocus={(e) => { e.currentTarget.style.borderColor = color; e.currentTarget.style.boxShadow = `0 0 0 3px ${color}22`; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = ""; e.currentTarget.style.boxShadow = "none"; }} />
          </div>
        )}
        <div ref={payRef} />
        <div ref={addrRef} className="mt-3" />
        {promo && (
          <div className="mt-3">
            <label htmlFor="pay-code" className="mb-1 block text-[13.5px] font-medium text-slate-600">{L.promo}</label>
            <div className="flex gap-2">
              <input id="pay-code" value={code} onChange={(e) => setCode(e.target.value)} className="h-11 min-w-0 flex-1 rounded-[10px] border border-slate-200 bg-white px-3 text-[15px] uppercase text-[#0b1f3a]" />
              <button type="button" onClick={applyCode} disabled={!code.trim() || busy} className="h-11 rounded-[10px] border border-slate-200 px-4 text-[14px] font-semibold text-[#0b1f3a] hover:bg-slate-50 disabled:opacity-50">{L.apply}</button>
            </div>
            {codeMsg && <p role="status" className={`mt-1 text-[13px] ${codeMsg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{codeMsg.text}</p>}
          </div>
        )}
      </div>

      <button type="button" onClick={pay} disabled={busy || !ready}
        className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-[15px] font-semibold text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:brightness-95 disabled:translate-y-0 disabled:opacity-60"
        style={{ background: color }}>
        {busy ? L.paying : payLabel ?? `${L.pay} ${total}`}
      </button>
      {err && <p role="alert" className="mt-2 text-[13px] text-red-600">{err}</p>}

      <div className="mt-2 flex items-center justify-between gap-2 text-[12.5px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>{L.secure}
        </span>
        {!busy && <button type="button" onClick={onBack} className="font-medium hover:underline" style={{ color }}>{L.back}</button>}
      </div>
    </div>
  );
}

import Image from "next/image";
import { admin } from "@/lib/push";
import { stripeReady } from "@/lib/stripe";
import { syncAccount } from "@/lib/stripe-sync";
import { inviteByToken, inviteOk } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";
export const metadata = { title: "BrightPro · Card payments", robots: { index: false, follow: false } };

// =====================================================================
// Paso 10.6 · Página del enlace de registro que manda el super admin (no necesita cuenta).
// Explica qué tener a la mano y lleva al registro de Stripe. Al regresar (?back=1) muestra cómo quedó.
// =====================================================================
const TX = {
  es: {
    hi: "Activa los pagos con tarjeta", for: "Para", intro: "Tus clientes podrán pagar sus facturas con tarjeta, Apple Pay o Google Pay desde el enlace de la factura. El dinero llega a tu banco, normalmente en unos 2 días hábiles.",
    safe: "Tus datos se escriben directo en la página segura de Stripe. BrightPro nunca ve ni guarda tu SSN ni los datos de tu banco.",
    need: "Ten a la mano", n1: "Tu número de seguro social (SSN) o ITIN. Si tu negocio es LLC o corporación, también tu EIN.", n2: "Los datos de la cuenta de banco donde quieres recibir el dinero (o tu usuario del banco en línea).", n3: "Tu celular, para el código de verificación.",
    steps: "Lo que te va a pedir Stripe", s: ["Crear tu cuenta (correo y contraseña) o entrar si ya tienes una.", "Tipo de negocio: a tu nombre (Unregistered business) o LLC / corporación (Registered business).", "Datos del negocio: nombre, dirección, teléfono y a qué te dedicas.", "Tus datos como dueño: nombre, fecha de nacimiento, dirección y SSN o ITIN.", "Tu cuenta de banco para los depósitos.", "El nombre que verán tus clientes en su estado de cuenta.", "Revisar y enviar. Stripe te regresa aquí."],
    start: "Empezar en Stripe", cont: "Continuar en Stripe", time: "Toma unos 10 minutos.",
    itin: "¿Sin seguro social? Stripe acepta ITIN para negocios a tu nombre. Sin SSN ni ITIN no se puede abrir la cuenta, pero puedes seguir cobrando por Zelle, cheque o efectivo.",
    ready: "¡Listo! Ya puedes cobrar con tarjeta", readyText: "Tu cuenta de Stripe está activa. Tus facturas ya muestran la opción de pagar con tarjeta. Puedes cerrar esta página.",
    noPayout: "Stripe todavía está revisando tu cuenta de banco; los depósitos se activan en cuanto la apruebe.",
    review: "Stripe está revisando tus datos", reviewText: "Ya enviaste todo. Stripe suele aprobar en unos minutos; a veces tarda un día. Te avisaremos cuando quede activa.",
    missing: "A Stripe le falta información", missingText: "Continúa donde te quedaste para terminar.", missingN: (n: number) => `Le falta${n === 1 ? "" : "n"} ${n} dato${n === 1 ? "" : "s"}.`,
    dead: "Este enlace ya no sirve", deadText: "Venció o lo reemplazamos por uno nuevo. Pídele a BrightPro un enlace nuevo.",
    err: "Stripe no se pudo abrir en este momento. Intenta de nuevo en un minuto.", support: "¿Dudas? Llámanos o escríbenos al 469-349-2651.", other: "English",
  },
  en: {
    hi: "Turn on card payments", for: "For", intro: "Your customers will be able to pay their invoices by card, Apple Pay or Google Pay from the invoice link. The money reaches your bank, usually in about 2 business days.",
    safe: "You type your details directly on Stripe's secure page. BrightPro never sees or stores your SSN or bank details.",
    need: "Have handy", n1: "Your Social Security Number (SSN) or ITIN. If your business is an LLC or corporation, also your EIN.", n2: "The bank account where you want to receive the money (or your online banking login).", n3: "Your phone, for the verification code.",
    steps: "What Stripe will ask", s: ["Create your account (email and password) or sign in if you have one.", "Business type: under your own name (Unregistered business) or LLC / corporation (Registered business).", "Business details: name, address, phone and what you do.", "Your owner details: name, date of birth, address and SSN or ITIN.", "Your bank account for payouts.", "The name your customers will see on their statement.", "Review and submit. Stripe brings you back here."],
    start: "Start on Stripe", cont: "Continue on Stripe", time: "It takes about 10 minutes.",
    itin: "No Social Security Number? Stripe accepts an ITIN for businesses under your own name. Without an SSN or ITIN the account can't be opened, but you can keep collecting by Zelle, check or cash.",
    ready: "All set! You can take card payments", readyText: "Your Stripe account is active. Your invoices now show the option to pay by card. You can close this page.",
    noPayout: "Stripe is still reviewing your bank account; payouts turn on as soon as it's approved.",
    review: "Stripe is reviewing your details", reviewText: "You sent everything. Stripe usually approves in a few minutes; sometimes it takes a day. We'll let you know when it's active.",
    missing: "Stripe needs more information", missingText: "Continue where you left off to finish.", missingN: (n: number) => `${n} item${n === 1 ? "" : "s"} missing.`,
    dead: "This link no longer works", deadText: "It expired or we replaced it with a new one. Ask BrightPro for a new link.",
    err: "Stripe couldn't be opened right now. Try again in a minute.", support: "Questions? Call or text us at 469-349-2651.", other: "Español",
  },
};

type Acct = { account_id: string; status: string; charges_enabled: boolean; payouts_enabled: boolean; due_count: number };

export default async function ConnectInvitePage({ params, searchParams }: { params: { token: string }; searchParams?: { back?: string; error?: string; lang?: string } }) {
  const db = admin();
  const inv = db ? await inviteByToken(db, params.token) : null;
  const lang = searchParams?.lang === "en" || searchParams?.lang === "es" ? searchParams.lang : inv?.lang ?? "es";
  const t = TX[lang];
  const alive = inviteOk(inv) && stripeReady();

  let company = "", acct: Acct | null = null;
  if (db && inv) {
    const [{ data: co }, { data: a }] = await Promise.all([
      db.from("companies").select("name").eq("id", inv.company_id).maybeSingle(),
      db.from("stripe_accounts").select("account_id, status, charges_enabled, payouts_enabled, due_count").eq("company_id", inv.company_id).maybeSingle(),
    ]);
    company = (co?.name as string) ?? "";
    acct = (a as Acct | null) ?? null;
    // De regreso de Stripe: se pregunta cómo quedó la cuenta
    if (acct && searchParams?.back && stripeReady()) {
      const st = await syncAccount(db, acct.account_id).catch(() => null);
      if (st) acct = { ...acct, ...st };
    }
  }

  const go = `/api/stripe/invite/${encodeURIComponent(params.token)}`;
  const otherLang = `?lang=${lang === "es" ? "en" : "es"}${searchParams?.back ? "&back=1" : ""}`;
  const card = "rounded-2xl border border-slate-200 bg-white p-5 sm:p-6";
  const btn = "inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0f766e] px-5 py-3 text-[15px] font-semibold text-white transition-all hover:-translate-y-px hover:bg-[#0c5f59] sm:w-auto";
  const ready = Boolean(acct?.charges_enabled);
  const started = Boolean(acct);

  return (
    <main className="min-h-screen bg-[#f6f8fa] px-4 py-8 text-[#0b1f3a]">
      <div className="mx-auto max-w-[620px]">
        <div className="mb-6 flex items-center justify-between">
          <Image src="/logo-brightpro.png" alt="BrightPro" width={140} height={36} className="h-8 w-auto" priority />
          <a href={otherLang} className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-slate-500 hover:text-[#0f766e]">{t.other}</a>
        </div>

        {!inv || (!alive && !ready) ? (
          <div className={card}>
            <h1 className="text-[20px] font-semibold">{t.dead}</h1>
            <p className="mt-2 text-[14.5px] text-slate-600">{t.deadText}</p>
            <p className="mt-4 text-[13.5px] text-slate-500">{t.support}</p>
          </div>
        ) : ready ? (
          <div className={card}>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e2f3ef] text-[#0f766e]">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </span>
            <h1 className="mt-3 text-[20px] font-semibold">{t.ready}</h1>
            {company && <p className="mt-1 text-[13.5px] text-slate-500">{company}</p>}
            <p className="mt-3 text-[14.5px] text-slate-600">{t.readyText}</p>
            {!acct?.payouts_enabled && <p className="mt-3 text-[13.5px] text-amber-700">{t.noPayout}</p>}
          </div>
        ) : (
          <>
            {searchParams?.error && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[14px] text-red-700">{t.err}</p>}
            {started && acct!.due_count === 0 && searchParams?.back ? (
              <div className={`${card} mb-4`}>
                <h1 className="text-[18px] font-semibold">{t.review}</h1>
                <p className="mt-2 text-[14.5px] text-slate-600">{t.reviewText}</p>
              </div>
            ) : started && acct!.due_count > 0 ? (
              <div className={`${card} mb-4 border-l-4 border-l-amber-400`}>
                <h1 className="text-[18px] font-semibold">{t.missing}</h1>
                <p className="mt-1.5 text-[14.5px] text-slate-600">{t.missingN(acct!.due_count)} {t.missingText}</p>
                <a href={go} className={`${btn} mt-4`}>{t.cont}</a>
              </div>
            ) : null}

            <div className={card}>
              <h1 className="text-[22px] font-semibold tracking-tight">{t.hi}</h1>
              {company && <p className="mt-0.5 text-[13.5px] text-slate-500">{t.for} {company}</p>}
              <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600">{t.intro}</p>
              <p className="mt-3 flex gap-2 rounded-xl bg-[#f1f6fb] px-3.5 py-3 text-[13.5px] text-[#334155]">
                <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                {t.safe}
              </p>

              <h2 className="mt-5 text-[14px] font-bold uppercase tracking-wide text-slate-500">{t.need}</h2>
              <ul className="mt-2 space-y-1.5 text-[14.5px] text-slate-700">
                {[t.n1, t.n2, t.n3].map((x) => <li key={x} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#14a39a]" />{x}</li>)}
              </ul>

              <h2 className="mt-5 text-[14px] font-bold uppercase tracking-wide text-slate-500">{t.steps}</h2>
              <ol className="mt-2 space-y-2 text-[14.5px] text-slate-700">
                {t.s.map((x, i) => (
                  <li key={x} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e9f7f4] text-[12.5px] font-bold text-[#0f766e]">{i + 1}</span><span className="pt-0.5">{x}</span></li>
                ))}
              </ol>

              <div className="mt-6 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
                <a href={go} className={btn}>{started ? t.cont : t.start}</a>
                <span className="text-[13px] text-slate-500">{t.time}</span>
              </div>
              <p className="mt-5 border-t border-slate-100 pt-4 text-[13px] text-slate-500">{t.itin}</p>
            </div>
            <p className="mt-4 text-center text-[13px] text-slate-500">{t.support}</p>
          </>
        )}
      </div>
    </main>
  );
}

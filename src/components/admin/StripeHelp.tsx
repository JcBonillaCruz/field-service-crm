"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { phoneDigits } from "@/lib/billing";
import { ALERTS_EVENT } from "@/components/admin/AdminBell";
import AdminIcon from "@/components/admin/AdminIcon";

// =====================================================================
// Paso 10.6 · Ayudar a conectar Stripe (ficha de la compañía en /admin)
// Estado de su cuenta, lo que pide Stripe, y el enlace de registro para mandarlo o abrirlo juntos.
// =====================================================================
export type StripeHelpAcct = { status: string; charges_enabled: boolean; payouts_enabled: boolean; due_count: number; due_items: string[]; updated_at: string; live: boolean } | null;
export type StripeHelpAsk = { ago: string; phone: string | null; best: string; note: string | null; name: string | null } | null;
export type StripeHelpInvite = { url: string; lang: "es" | "en"; expires: string; until: string; opened: number; lastOpened: string | null; message: string } | null;

const ghost = "flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] font-semibold text-[#0b1f3a] transition-all hover:-translate-y-px hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-50";
const primary = "flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-50";

export default function StripeHelp({ id, acct, invite, phone: ownerPhone, email, ownerLang, blocked, ask = null }: {
  id: string; acct: StripeHelpAcct; invite: StripeHelpInvite; phone: string | null; email: string | null; ownerLang: "es" | "en"; blocked: "none" | "beta" | null; ask?: StripeHelpAsk;
}) {
  const t = useTranslations("adminStripe");
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [lang, setLang] = useState<"es" | "en">(invite?.lang ?? ownerLang);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  // Paso 10.8b: llegando desde el aviso (?flash=help) el recuadro de ayuda baja a la vista y late
  const flash = useSearchParams()?.get("flash") === "help";
  const askRef = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(flash);
  useEffect(() => {
    if (!flash) return;
    const el = askRef.current;
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    const id = setTimeout(() => setBeat(false), 6000);
    return () => clearTimeout(id);
  }, [flash]);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action); setMsg(null);
    const r = await fetch("/api/admin/stripe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, ...extra }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(null);
    if (r?.ok) {
      if (action === "handled") window.dispatchEvent(new Event(ALERTS_EVENT));
      setMsg({ ok: true, text: t(action === "invite" ? "okInvite" : action === "revoke" ? "okRevoke" : action === "handled" ? "okHandled" : "okSync") });
      router.refresh();
    } else setMsg({ ok: false, text: j.error === "beta" ? t("onlyHere") : j.error || t("error") });
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* sin portapapeles */ }
  }

  // Estado
  const state = !acct ? "none" : acct.charges_enabled ? "ready" : acct.due_count > 0 ? "missing" : "review";
  const pill = { none: "bg-[#eef1f5] text-[#475569]", missing: "bg-amber-50 text-amber-700", review: "bg-[#eaf1fb] text-[#2b5c9e]", ready: "bg-[#e2f3ef] text-[#0f766e]" }[state];

  // Teléfono para mandar el enlace: el de la solicitud de ayuda si lo dejó, si no el de la compañía
  const phone = ask?.phone || ownerPhone;
  const askBox = ask && (
    <div ref={askRef} className={`mb-4 scroll-mt-24 rounded-xl border border-[#f3c9ad] bg-[#fff6f0] px-4 py-3 ${beat ? "animate-[bp-help-hl_1.1s_ease-in-out_infinite]" : ""}`}>
      <p className="flex items-center gap-2 text-[13.5px] font-semibold text-[#b4531d]"><AdminIcon name="bell" size={15} />{t("helpAsked", { d: ask.ago })}</p>
      <p className="mt-1 text-[13px] text-[#5b4636]">{[ask.name, ask.phone, t("helpBest", { t: t(`bt.${ask.best}`) })].filter(Boolean).join(" · ")}</p>
      {ask.note && <p className="mt-1.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-[13px] text-[#5b4636]">{ask.note}</p>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {ask.phone && <a href={`tel:+${phoneDigits(ask.phone)}`} className={ghost}><AdminIcon name="message" size={15} />{t("call")}</a>}
        <button type="button" onClick={() => act("handled")} disabled={busy !== null} className={ghost}><AdminIcon name="check" size={15} />{t("handled")}</button>
      </div>
    </div>
  );

  if (blocked) {
    return <div>{askBox}<p className="text-[13.5px] text-slate-500">{t(blocked === "none" ? "notSetUp" : "onlyHere")}</p></div>;
  }

  const d = phone ? phoneDigits(phone) : "";
  const body = invite ? encodeURIComponent(invite.message) : "";
  const subject = encodeURIComponent(t("mailSubject"));

  return (
    <div>
      {askBox}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold ${pill}`}>{t(`st.${state}`)}</span>
        {acct && !acct.live && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-700">{t("test")}</span>}
        {acct && (
          <button type="button" onClick={() => act("sync")} disabled={busy !== null} className="ml-auto flex items-center gap-1.5 text-[13px] font-semibold text-slate-500 hover:text-[#0f766e] disabled:opacity-50">
            <AdminIcon name="swap" size={14} />{busy === "sync" ? t("checking") : t("check")}
          </button>
        )}
      </div>
      <p className="mt-2 text-[13.5px] text-slate-600">{t(`stText.${state}`)}</p>

      {acct && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
          <span className={acct.charges_enabled ? "text-[#0f766e]" : "text-slate-400"}>{acct.charges_enabled ? "✓" : "○"} {t("cards")}</span>
          <span className={acct.payouts_enabled ? "text-[#0f766e]" : "text-slate-400"}>{acct.payouts_enabled ? "✓" : "○"} {t("payouts")}</span>
        </div>
      )}

      {acct && acct.due_items.length > 0 && !acct.charges_enabled && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
          <p className="text-[12.5px] font-bold uppercase tracking-wide text-amber-800">{t("asks")}</p>
          <ul className="mt-1.5 space-y-1 text-[13.5px] text-[#4a3b10]">{acct.due_items.map((x) => <li key={x} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />{x}</li>)}</ul>
          <p className="mt-2 text-[12px] text-amber-800/80">{t("asksNote")}</p>
        </div>
      )}

      {state !== "ready" && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          {invite ? (
            <>
              <p className="text-[12.5px] font-bold uppercase tracking-wide text-slate-500">{t("linkTitle")}</p>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-slate-600">{invite.url}</span>
                <button type="button" onClick={() => copy(invite.url)} className="whitespace-nowrap text-[13px] font-semibold text-[#0f766e] hover:underline">{copied ? t("copied") : t("copy")}</button>
              </div>
              <p className="mt-1.5 text-[12.5px] text-slate-500">
                {t("expires", { d: invite.expires })} · {invite.lang === "es" ? "Español" : "English"} · {invite.opened ? t("opened", { n: invite.opened, d: invite.lastOpened ?? "" }) : t("notOpened")}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {d ? (
                  <>
                    <a href={`https://wa.me/${d}?text=${body}`} target="_blank" rel="noreferrer" className={ghost}><AdminIcon name="whatsapp" size={15} />WhatsApp</a>
                    <a href={`sms:+${d}?&body=${body}`} className={ghost}><AdminIcon name="message" size={15} />{t("text")}</a>
                  </>
                ) : null}
                {email && <a href={`mailto:${email}?subject=${subject}&body=${body}`} className={ghost}><AdminIcon name="mail" size={15} />{t("email")}</a>}
                <button type="button" onClick={() => copy(invite.message)} className={ghost}><AdminIcon name="note" size={15} />{t("copyMsg")}</button>
                <a href={invite.url} target="_blank" rel="noreferrer" className={ghost}><AdminIcon name="open" size={15} />{t("together")}</a>
              </div>
              {!d && <p className="mt-2 text-[12.5px] text-slate-400">{t("noPhone")}</p>}
              <div className="mt-3 flex flex-wrap gap-4 text-[13px]">
                <button type="button" onClick={() => act("invite", { lang })} disabled={busy !== null} className="font-semibold text-slate-500 hover:text-[#0f766e] disabled:opacity-50">{busy === "invite" ? t("creating") : t("newLink")}</button>
                <button type="button" onClick={() => act("revoke")} disabled={busy !== null} className="font-semibold text-slate-500 hover:text-red-600 disabled:opacity-50">{t("revoke")}</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[13.5px] text-slate-600">{t("howTo")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  {(["es", "en"] as const).map((l) => (
                    <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-md px-3 py-1.5 text-[13px] font-semibold ${lang === l ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500"}`}>{l === "es" ? "Español" : "English"}</button>
                  ))}
                </div>
                <button type="button" onClick={() => act("invite", { lang })} disabled={busy !== null} className={primary}><AdminIcon name="card" size={16} />{busy === "invite" ? t("creating") : t("create")}</button>
              </div>
            </>
          )}
        </div>
      )}

      <p className="mt-4 flex gap-2 text-[12.5px] text-slate-500"><AdminIcon name="alert" size={14} className="mt-0.5 shrink-0" />{t("privacy")}</p>
      {msg && <p className={`mt-3 flex items-center gap-1.5 text-[13.5px] font-medium ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.ok && <AdminIcon name="check" size={15} />}{msg.text}</p>}
    </div>
  );
}

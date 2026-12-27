"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { askConfirm } from "@/lib/confirm";
import type { Role } from "@/lib/types";
import { CARD_PCT_MAX, cardPriceCopy } from "@/lib/card-price";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

// =====================================================================
// Paso 10.1 · Ajustes → Pagos en línea
// El dueño conecta su propia cuenta de Stripe (registro hospedado por Stripe). Gerente y oficina ven el estado.
// Las tarifas las cobra Stripe a la empresa; el dinero llega directo a su banco.
// =====================================================================
export type PayAccount = {
  account_id: string; status: "pending" | "active" | "restricted"; charges_enabled: boolean; payouts_enabled: boolean; details_submitted: boolean;
  ach_ready: boolean; due_count: number; accept_ach: boolean; allow_partial: boolean;
  card_pct: number; offline_note: string | null; // Paso 10b
};

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <section className={`rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 ${className}`}>{children}</section>
);

function Toggle({ on, onChange, disabled, label, sub }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; sub: string }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium text-[#0b1f3a]">{label}</p>
        <p className="text-[12.5px] leading-snug text-slate-500">{sub}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}

// Ilustración: tarjeta y banco (mismo estilo de íconos de la app)
const Art = () => (
  <svg viewBox="0 0 64 64" className="h-12 w-12 shrink-0" aria-hidden="true">
    <rect x="6" y="16" width="40" height="28" rx="6" fill="#e9f7f4" stroke="#0f766e" strokeWidth="2" />
    <rect x="6" y="23" width="40" height="6" fill="#14a39a" opacity=".85" />
    <rect x="12" y="34" width="12" height="4" rx="2" fill="#0f766e" opacity=".55" />
    <circle cx="46" cy="42" r="13" fill="#fff" stroke="#0f766e" strokeWidth="2" />
    <path d="m40.5 42 3.8 3.8 7.2-7.6" fill="none" stroke="#16a34a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Paso 10c · Mini tutorial: los mismos pasos que pide Stripe, para que el dueño sepa qué tener a la mano
function Guide({ t, open: start }: { t: ReturnType<typeof useTranslations>; open: boolean }) {
  const [open, setOpen] = useState(start);
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-[#f8fafc]">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
        <span><span className="block text-[14px] font-semibold text-[#0b1f3a]">{t("gTitle")}</span><span className="block text-[12.5px] text-slate-500">{t("gSub")}</span></span>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 8 5 5 5-5" /></svg>
      </button>
      {open && (
        <div className="border-t border-slate-200 px-4 pb-4 pt-3">
          <p className="text-[13px] font-medium text-[#0b1f3a]">{t("gNeed")}</p>
          <ul className="mt-1.5 space-y-1 text-[13px] text-slate-600">
            <li>• {t("gNeed1")}</li><li>• {t("gNeed2")}</li><li>• {t("gNeed3")}</li>
          </ul>
          <ol className="mt-4 space-y-3">
            {steps.map((n) => (
              <li key={n} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e9f7f4] text-[12px] font-semibold text-[#0f766e]">{n}</span>
                <span className="min-w-0"><span className="block text-[13.5px] font-semibold text-[#0b1f3a]">{t(`g${n}`)}</span><span className="block text-[12.5px] leading-snug text-slate-500">{t(`g${n}d`)}</span></span>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-lg bg-white px-3 py-2 text-[12.5px] leading-snug text-slate-500 ring-1 ring-slate-200">{t("gItin")}</p>
        </div>
      )}
    </div>
  );
}

// Paso 10.6c · "Pedir ayuda para conectar": el equipo de BrightPro llama y lo guía (o lo hace junto con él).
function HelpRequest({ t, sentAt }: { t: ReturnType<typeof useTranslations>; sentAt: string | null }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [best, setBest] = useState("any");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<string | null>(sentAt);
  async function send() {
    setBusy(true); setErr("");
    const r = await fetch("/api/stripe/help", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, best_time: best, note }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(j.error === "phone" ? t("hPhoneErr") : j.error === "rate" ? t("hRate") : t("errSave")); return; }
    setDone(String(j.at || new Date().toISOString()));
  }
  const when = done ? new Date(done).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  return (
    <>
      {done && !open ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-[#cfe9e2] bg-[#f3fbf8] px-3.5 py-2.5 text-[13px] text-[#0f5f58]">
          <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
          {t("hSentNote", { d: when })}
        </p>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#0f766e] hover:underline">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>
          {t("hButton")}
        </button>
      )}
      <FloatModal open={open} onClose={() => setOpen(false)} label={t("hTitle")}>
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div><h3 className="text-[16px] font-semibold text-[#0b1f3a]">{done ? t("hDoneTitle") : t("hTitle")}</h3>{!done && <p className="mt-1 text-[13px] text-slate-500">{t("hSub")}</p>}</div>
          <FloatClose onClick={() => setOpen(false)} label={t("hClose")} />
        </div>
        {done ? (
          <div className="px-5 pb-5 pt-3">
            <p className="text-[14px] leading-relaxed text-slate-600">{t("hDoneText")}</p>
            <div className="mt-4 flex justify-end"><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white">{t("hOk")}</button></div>
          </div>
        ) : (
          <div className="space-y-3 overflow-y-auto px-5 pb-5 pt-3">
            <label className="block text-[13px] font-medium text-slate-600">{t("hPhone")}
              <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(469) 000-0000"
                className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-[15px] outline-none focus:border-[#14a39a]" />
            </label>
            <div className="text-[13px] font-medium text-slate-600">{t("hBest")}
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {(["morning", "afternoon", "evening", "any"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setBest(k)} className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border text-[13px] font-semibold ${best === k ? "border-[#14a39a] bg-[#f3fbf8] text-[#0f766e]" : "border-slate-200 text-slate-600"}`}>
                    <span className={`h-3.5 w-3.5 rounded-full border-2 ${best === k ? "border-[#0f766e] bg-[#0f766e] shadow-[inset_0_0_0_2px_#fff]" : "border-slate-300"}`} />{t(`hT.${k}`)}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-[13px] font-medium text-slate-600">{t("hNote")}
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("hNotePh")} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-[14px] outline-none focus:border-[#14a39a]" />
            </label>
            <p className="rounded-lg bg-[#f1f6fb] px-3 py-2 text-[12.5px] text-slate-600">{t("hSafe")}</p>
            {err && <p role="alert" className="text-[13px] text-red-600">{err}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-[14px] font-semibold text-slate-600">{t("hCancel")}</button>
              <button type="button" onClick={send} disabled={busy} className="h-10 rounded-lg bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white disabled:opacity-60">{busy ? t("hSending") : t("hSend")}</button>
            </div>
          </div>
        )}
      </FloatModal>
    </>
  );
}

export default function OnlinePayments({ role, account, feePct, test, month, back, failed, helpAt = null }: {
  role: Role | null; account: PayAccount | null; feePct: number; test: boolean; month: { count: number; total: number }; back: boolean; failed: boolean; helpAt?: string | null;
}) {
  const t = useTranslations("onlinePay");
  const router = useRouter();
  const owner = role === "owner";
  const boss = role === "owner" || role === "manager";
  const [acct, setAcct] = useState(account);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState(failed ? t("errConnect") : "");
  const [note, setNote] = useState("");
  const [pctText, setPctText] = useState(String(Number(account?.card_pct) > 0 ? Number(account?.card_pct) : 3));
  const [offline, setOffline] = useState(account?.offline_note ?? "");

  async function connect() {
    setBusy("connect"); setErr("");
    const res = await fetch("/api/stripe/connect", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) { setBusy(""); setErr(j.error || t("errConnect")); return; }
    window.location.href = j.url as string;
  }
  async function save(patch: Partial<Pick<PayAccount, "accept_ach" | "allow_partial" | "card_pct" | "offline_note">>) {
    if (!acct || !boss) return;
    const prev = acct;
    setAcct({ ...acct, ...patch }); setNote("");
    const res = await fetch("/api/stripe/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!res.ok) { setAcct(prev); setErr(t("errSave")); return; }
    setNote(t("saved")); setTimeout(() => setNote(""), 1600);
  }
  async function refresh() {
    setBusy("refresh");
    await fetch("/api/stripe/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh: true }) });
    setBusy(""); router.refresh();
  }
  async function disconnect() {
    if (!(await askConfirm({ title: t("discQ"), message: t("discMsg"), confirmLabel: t("disconnect"), tone: "danger" }))) return;
    setBusy("disc");
    const res = await fetch("/api/stripe/settings", { method: "DELETE" });
    setBusy("");
    if (!res.ok) { setErr(t("errSave")); return; }
    setAcct(null); router.refresh();
  }

  const pill = !acct ? null : acct.status === "active"
    ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e7f6ee] px-2.5 py-1 text-[12px] font-semibold text-[#15803d]"><span className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" />{t("active")}</span>
    : acct.status === "restricted"
      ? <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-700"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />{t("needsInfo")}</span>
      : <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[12px] font-semibold text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-slate-400" />{t("pending")}</span>;

  const btn = "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-[14px] font-semibold transition-all duration-150 hover:-translate-y-0.5 disabled:opacity-60";
  return (
    <div className="space-y-4 px-4 py-5 sm:px-7 sm:py-6" data-tour="online-pay">
      {test && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-800">{t("testMode")}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{err}</p>}

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <Art />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-[16px] font-semibold text-[#0b1f3a]">{t("title")}</h3>{pill}</div>
            <p className="mt-1 text-[13.5px] leading-relaxed text-slate-600">{t("intro")}</p>
          </div>
        </div>

        {!acct && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            {owner ? (
              <button type="button" onClick={connect} disabled={busy === "connect"} className={`${btn} bg-[#635bff] text-white hover:bg-[#5249e8]`}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
                {busy === "connect" ? t("opening") : t("connect")}
              </button>
            ) : <p className="text-[13px] text-slate-500">{t("ownerOnly")}</p>}
            <HelpRequest t={t} sentAt={helpAt} />
            <p className="mt-3 text-[12.5px] text-slate-500">{t("howConnect")}</p>
            <Guide t={t} open />
          </div>
        )}

        {acct && acct.status !== "active" && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-[#f8fafc] p-4">
            <p className="text-[13.5px] text-slate-700">{acct.details_submitted ? t("reviewing", { n: acct.due_count }) : t("unfinished")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {owner && !acct.details_submitted && <button type="button" onClick={connect} disabled={busy === "connect"} className={`${btn} bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}>{busy === "connect" ? t("opening") : t("continue")}</button>}
              <button type="button" onClick={refresh} disabled={busy === "refresh"} className={`${btn} border border-slate-200 bg-white text-[#0f766e] hover:border-[#0f766e]`}>{busy === "refresh" ? t("checking") : t("check")}</button>
            </div>
            {back && <p className="mt-2 text-[12.5px] text-slate-500">{t("backNote")}</p>}
            <HelpRequest t={t} sentAt={helpAt} />
            <Guide t={t} open={false} />
          </div>
        )}

        {acct?.status === "active" && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3.5">
              <p className="text-[12px] text-slate-500">{t("last30")}</p>
              <p className="mt-0.5 text-[17px] font-semibold tabular-nums text-[#0b1f3a]">${month.total.toFixed(2)}</p>
              <p className="text-[12px] text-slate-500">{t("payments", { n: month.count })}</p>
            </div>
            <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer"
              className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 transition-all hover:-translate-y-0.5 hover:border-[#bfe7de]">
              <span><span className="block text-[14px] font-semibold text-[#0b1f3a]">{t("openStripe")}</span><span className="block text-[12px] text-slate-500">{t("openStripeSub")}</span></span>
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400 group-hover:text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3M11 4h5v5M9.5 10.5 16 4" /></svg>
            </a>
          </div>
        )}
      </Card>

      {acct && (
        <Card>
          <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("options")}</h3>
          <div className="divide-y divide-slate-100">
            <Toggle on label={t("card")} sub={t("cardSub")} onChange={() => undefined} disabled />
            <Toggle on={acct.allow_partial} disabled={!boss} onChange={(v) => save({ allow_partial: v })} label={t("partial")} sub={t("partialSub")} />
          </div>
          {note && <p className="pt-1 text-[12.5px] text-[#15803d]">{note}</p>}
        </Card>
      )}

      {acct && (() => {
        const on = Number(acct.card_pct) > 0;
        const ex = cardPriceCopy(t("lang"), 450, on ? Number(acct.card_pct) : Number(pctText) || 3);
        const savePct = () => { const n = Math.min(Math.max(Number(pctText) || 0, 0.5), CARD_PCT_MAX); setPctText(String(n)); if (n !== Number(acct.card_pct)) save({ card_pct: n }); };
        return (
          <Card>
            <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("cardTitle")}</h3>
            <Toggle on={on} disabled={!boss} onChange={(v) => save({ card_pct: v ? Math.min(Math.max(Number(pctText) || 3, 0.5), CARD_PCT_MAX) : 0 })}
              label={t("cardOn")} sub={t("cardOnSub")} />
            {on && (
              <div className="space-y-4 pb-1">
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="card-pct" className="text-[13.5px] text-slate-600">{t("cardPct")}</label>
                  <div className="flex w-[104px] items-center rounded-lg border border-slate-200 px-3 focus-within:border-[#0f766e]">
                    <input id="card-pct" inputMode="decimal" disabled={!boss} value={pctText} onChange={(e) => setPctText(e.target.value.replace(/[^0-9.]/g, ""))} onBlur={savePct}
                      className="w-full bg-transparent py-2 text-[15px] tabular-nums focus:outline-none" />
                    <span className="text-slate-400">%</span>
                  </div>
                  <span className="text-[12.5px] text-slate-500">{t("cardMax", { n: CARD_PCT_MAX })}</span>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#f8fafc] p-3.5">
                  <p className="text-[12px] font-medium uppercase tracking-wide text-slate-400">{t("cardExample")}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200"><p className="text-[12.5px] text-slate-500">{ex.cardLabel}</p><p className="text-[16px] font-semibold tabular-nums text-[#0b1f3a]">${ex.card.toFixed(2)}</p></div>
                    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200"><p className="text-[12.5px] text-slate-500">{ex.cashLabel}</p><p className="text-[16px] font-semibold tabular-nums text-[#0b1f3a]">${ex.cash.toFixed(2)}</p></div>
                  </div>
                  <p className="mt-2 text-[12.5px] leading-snug text-slate-500">{ex.note}</p>
                </div>
              </div>
            )}
            <div className="border-t border-slate-100 pt-3">
              <label htmlFor="offline-note" className="text-[14.5px] font-medium text-[#0b1f3a]">{t("offlineTitle")}</label>
              <p className="text-[12.5px] text-slate-500">{t("offlineSub")}</p>
              <textarea id="offline-note" rows={3} maxLength={500} disabled={!boss} value={offline} onChange={(e) => setOffline(e.target.value)}
                onBlur={() => { if ((offline.trim() || null) !== (acct.offline_note || null)) save({ offline_note: offline.trim() || null }); }}
                placeholder={t("offlinePh")} className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-[14px] focus:border-[#0f766e] focus:outline-none" />
            </div>
          </Card>
        );
      })()}

      <Card>
        <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("feesTitle")}</h3>
        <ul className="mt-2 space-y-1.5 text-[13.5px] text-slate-600">
          <li>{t("feeCard")}</li>
          {feePct > 0 && <li>{t("feeBp", { p: feePct })}</li>}
          <li>{t("feeWhere")}</li>
        </ul>
      </Card>

      {acct && owner && (
        <div className="flex justify-end">
          <button type="button" onClick={disconnect} disabled={busy === "disc"} className="text-[13px] font-medium text-red-600 hover:underline">{t("disconnect")}</button>
        </div>
      )}
    </div>
  );
}

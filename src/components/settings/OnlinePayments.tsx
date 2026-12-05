"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { askConfirm } from "@/lib/confirm";
import type { Role } from "@/lib/types";

// =====================================================================
// Paso 10.1 · Ajustes → Pagos en línea
// El dueño conecta su propia cuenta de Stripe (registro hospedado por Stripe). Gerente y oficina ven el estado.
// Las tarifas las cobra Stripe a la empresa; el dinero llega directo a su banco.
// =====================================================================
export type PayAccount = {
  account_id: string; status: "pending" | "active" | "restricted"; charges_enabled: boolean; payouts_enabled: boolean; details_submitted: boolean;
  ach_ready: boolean; due_count: number; accept_ach: boolean; allow_partial: boolean;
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

export default function OnlinePayments({ role, account, feePct, test, month, back, failed }: {
  role: Role | null; account: PayAccount | null; feePct: number; test: boolean; month: { count: number; total: number }; back: boolean; failed: boolean;
}) {
  const t = useTranslations("onlinePay");
  const router = useRouter();
  const owner = role === "owner";
  const boss = role === "owner" || role === "manager";
  const [acct, setAcct] = useState(account);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState(failed ? t("errConnect") : "");
  const [note, setNote] = useState("");

  async function connect() {
    setBusy("connect"); setErr("");
    const res = await fetch("/api/stripe/connect", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) { setBusy(""); setErr(j.error || t("errConnect")); return; }
    window.location.href = j.url as string;
  }
  async function save(patch: Partial<Pick<PayAccount, "accept_ach" | "allow_partial">>) {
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
    <div className="space-y-4 px-4 py-5 sm:px-7 sm:py-6">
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
            <p className="mt-3 text-[12.5px] text-slate-500">{t("howConnect")}</p>
          </div>
        )}

        {acct && acct.status !== "active" && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-[#f8fafc] p-4">
            <p className="text-[13.5px] text-slate-700">{acct.details_submitted ? t("reviewing", { n: acct.due_count }) : t("unfinished")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {owner && <button type="button" onClick={connect} disabled={busy === "connect"} className={`${btn} bg-[#0f766e] text-white hover:bg-[#0b5e57]`}>{busy === "connect" ? t("opening") : t("continue")}</button>}
              <button type="button" onClick={refresh} disabled={busy === "refresh"} className={`${btn} border border-slate-200 bg-white text-[#0f766e] hover:border-[#0f766e]`}>{busy === "refresh" ? t("checking") : t("check")}</button>
            </div>
            {back && <p className="mt-2 text-[12.5px] text-slate-500">{t("backNote")}</p>}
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
            <Toggle on={acct.accept_ach && acct.ach_ready} disabled={!boss || !acct.ach_ready} onChange={(v) => save({ accept_ach: v })}
              label={t("ach")} sub={acct.ach_ready ? t("achSub") : t("achOff")} />
            <Toggle on={acct.allow_partial} disabled={!boss} onChange={(v) => save({ allow_partial: v })} label={t("partial")} sub={t("partialSub")} />
          </div>
          {note && <p className="pt-1 text-[12.5px] text-[#15803d]">{note}</p>}
        </Card>
      )}

      <Card>
        <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("feesTitle")}</h3>
        <ul className="mt-2 space-y-1.5 text-[13.5px] text-slate-600">
          <li>{t("feeCard")}</li>
          <li>{t("feeAch")}</li>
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

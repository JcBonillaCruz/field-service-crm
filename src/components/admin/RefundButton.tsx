"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { btn, btnPrimary } from "@/components/admin/ui";

type Info = { card: boolean; paid: number; refunded: number; left: number; fee: number; prev?: { plan: string; until: string; next: string; price: number } | null };
const usd = (n: number) => `$${n.toFixed(2)}`;

function Pick({ on, onPick, label, hint, right }: { on: boolean; onPick: () => void; label: string; hint?: string; right?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="flex w-full items-start gap-3 py-2 text-left">
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-[#cbd3da] bg-white"}`}>{on && <span className="h-2 w-2 rounded-full bg-white" />}</span>
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold text-[#0b1f3a]">{label}</span>{hint && <span className="block text-[12.5px] text-[#5b6675]">{hint}</span>}</span>
      {right && <b className="text-[14px] tabular-nums">{right}</b>}
    </button>
  );
}

// Paso N.4 · Devolver un pago del plan: todo, menos la tarifa de Stripe u otra cantidad; y qué pasa con su cuenta
export default function RefundButton({ id, company, fix = false }: { id: string; company: string; fix?: boolean }) {
  const t = useTranslations("adminRefund");
  const ta = useTranslations("admin");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);
  const [how, setHow] = useState<"all" | "fee" | "other">("all");
  const [other, setOther] = useState("");
  const [acct, setAcct] = useState<"end" | "back" | "keep">("end");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ pending: boolean; warn: boolean; mailed: boolean } | null>(null);

  async function start() {
    setOpen(true); setInfo(null); setErr(""); setDone(null); setHow("all"); setOther(""); setAcct("end"); setNote("");
    const r = await fetch(`/api/admin/refund?id=${id}`, { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (r?.ok && j) { setInfo(j as Info); if ((j as Info).prev) setAcct("back"); } else setErr(t(j?.error === "env" ? "env" : "loadErr"));
  }
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  const only = Boolean(info && info.left <= 0 && info.prev); // ya se devolvió todo: solo falta arreglar su cuenta
  const less = info ? Math.round((info.left - info.fee) * 100) / 100 : 0;
  const amount = !info ? 0 : how === "all" ? info.left : how === "fee" ? less : Math.round((Number(other) || 0) * 100) / 100;
  const ok = only || (Boolean(info) && amount > 0 && amount <= (info?.left ?? 0) + 0.004);
  async function send() {
    if (!ok || busy) return;
    setBusy(true); setErr("");
    const r = await fetch("/api/admin/refund", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, amount: only ? 0 : amount, account: acct, note }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (r?.ok && j) { setDone(j); router.refresh(); } else setErr(t(r ? "err" : "errNet"));
  }
  const close = () => setOpen(false);

  return (
    <>
      <button type="button" onClick={start} className="whitespace-nowrap rounded-lg border border-[#e1e5ea] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#0b1f3a] hover:bg-[#f6f7f9]">{t(fix ? "fix" : "button")}</button>
      {open && createPortal(
        <FloatModal open onClose={close} label={t("title")} width={500}>
          <div className="flex items-start justify-between gap-3 border-b border-[#eef1f4] px-5 py-4">
            <div><h2 className="text-[17px] font-extrabold text-[#0b1f3a]">{t("title")}</h2><p className="text-[13px] text-[#5b6675]">{company}</p></div>
            <FloatClose onClick={close} label={t("close")} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {done ? (
              <div className="space-y-2 py-3" role="status">
                <p className="text-[16px] font-bold text-[#0f766e]">{amount > 0 ? t("done", { a: usd(amount) }) : t(done.warn ? "fixFail" : "fixDone")}</p>
                <p className="text-[13.5px] text-[#334155]">{amount > 0 && `${t(done.pending ? "donePending" : info?.card ? "doneCard" : "doneManual")} `}{t(done.mailed ? "mailed" : "noMail")}</p>
                {done.warn && amount > 0 && <p role="alert" className="text-[13.5px] font-semibold text-[#c03434]">{t("warn")}</p>}
              </div>
            ) : !info ? <p role={err ? "alert" : undefined} className={`py-6 text-center text-[14px] ${err ? "text-[#c03434]" : "text-[#5b6675]"}`}>{err || t("loading")}</p> : info.left <= 0 && !only ? <p className="py-6 text-center text-[14px] text-[#5b6675]">{t("nothing")}</p> : (
              <>
                <div className="space-y-1 text-[13.5px]">
                  <div className="flex justify-between"><span className="text-[#5b6675]">{t("paid")}</span><b className="tabular-nums">{usd(info.paid)}</b></div>
                  {info.refunded > 0 && <div className="flex justify-between"><span className="text-[#5b6675]">{t("already")}</span><b className="tabular-nums">−{usd(info.refunded)}</b></div>}
                  {info.card && <div className="flex justify-between"><span className="text-[#5b6675]">{t("fee")}</span><b className="tabular-nums text-[#c03434]">{usd(info.fee)}</b></div>}
                </div>
                {!info.card && <p className="mt-2 text-[13px] text-[#8a4b0f]">{t("manual")}</p>}
                {!only && <div role="radiogroup" aria-label={t("how")} className="mt-3 border-t border-[#eef1f4] pt-3">
                  <p className="text-[12.5px] font-bold text-[#5b6675]">{t("how")}</p>
                  <Pick on={how === "all"} onPick={() => setHow("all")} label={t("all")} hint={info.card && info.fee > 0 ? t("allHint", { f: usd(info.fee) }) : undefined} right={usd(info.left)} />
                  {info.card && info.fee > 0 && less > 0 && <Pick on={how === "fee"} onPick={() => setHow("fee")} label={t("less")} hint={t("lessHint")} right={usd(less)} />}
                  <Pick on={how === "other"} onPick={() => setHow("other")} label={t("other")} />
                  {how === "other" && <div className="ml-8 flex h-11 w-36 items-center rounded-xl border border-[#dfe4e9] px-3"><span className="text-[#5b6675]">$</span><input inputMode="decimal" aria-label={t("other")} value={other} onChange={(e) => setOther(e.target.value.replace(/[^0-9.]/g, ""))} className="w-full bg-transparent pl-1 text-[15px] font-bold tabular-nums outline-none" /></div>}
                  {how === "other" && amount > info.left && <p className="ml-8 mt-1 text-[12.5px] text-[#c03434]">{t("max", { a: usd(info.left) })}</p>}
                </div>}
                <div role="radiogroup" aria-label={t("account")} className="mt-3 border-t border-[#eef1f4] pt-3">
                  <p className="text-[12.5px] font-bold text-[#5b6675]">{t("account")}</p>
                  {info.prev && <Pick on={acct === "back"} onPick={() => setAcct("back")} label={t("prev", { p: ta(`plan.${info.prev.plan}`) })} hint={t("prevHint", { a: usd(info.prev.price), d: day(info.prev.next) })} />}
                  <Pick on={acct === "end"} onPick={() => setAcct("end")} label={t("end")} hint={t("endHint")} />
                  {!only && <Pick on={acct === "keep"} onPick={() => setAcct("keep")} label={t("keep")} hint={t("keepHint")} />}
                </div>
                {!only && <label className="mt-3 block text-[12.5px] font-bold text-[#5b6675]">{t("note")}<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-[#dfe4e9] px-3 text-[14px] font-normal text-[#0b1f3a] outline-none focus:border-[#0f766e]" /></label>}
                {err && <p role="alert" className="mt-2 text-[13px] font-semibold text-[#c03434]">{err}</p>}
              </>
            )}
          </div>
          <div className="flex justify-end gap-2.5 border-t border-[#eef1f4] px-5 py-3.5">
            <button type="button" onClick={close} className={btn}>{t(done ? "close" : "cancel")}</button>
            {!done && info && (info.left > 0 || only) && <button type="button" onClick={send} disabled={!ok || busy} className={btnPrimary}>{busy ? t(only ? "fixing" : "sending") : only ? t("fixSend") : t("send", { a: usd(amount) })}</button>}
          </div>
        </FloatModal>, document.body)}
    </>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { PayRow, Payroll, basisText, flagText } from "@/lib/payroll";
import { DamageLine, Due, costOf, dueFor, money2, partOf } from "@/lib/payroll-net";
import type { DeductionMap } from "@/lib/deductions";
import { payBody } from "@/lib/payroll-body";
import type { PayrollSettings } from "@/lib/payroll-settings";
import MoneyInput from "@/components/ui/MoneyInput";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { TechDot } from "@/components/jobs/EventBar";
import PayWindow, { H, Lbl, Row, White } from "@/components/team/payroll/PayWindow";
import { usePayTx } from "@/components/team/payroll/usePayTx";

type Kind = "regular" | "off" | "bonus";
type Preview = { payroll: Payroll; deductions: DeductionMap; charges: Record<string, DamageLine[]>; cap: number; wages: Record<string, number> };
export const Who = ({ r, size = 32 }: { r: Pick<PayRow, "member" | "name">; size?: number }) => r.member
  ? <TechDot t={{ initials: r.member.initials, color: r.member.color, avatar_url: r.member.avatar_url, name: r.member.full_name }} size={size} ring={false} />
  : <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700">{r.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>;

// Paso N.1b · Pagar nómina: periodo → horas y pagos → revisar y confirmar. Se guarda todo junto: todos o ninguno.
export default function RunWizard({ companyId, settings, start, onClose, onDone }: {
  companyId: string; settings: PayrollSettings; start: { from: string; to: string; paidOn: string; kind?: Kind }; onClose: () => void; onDone: (runId: string, sent: string) => void;
}) {
  const t = useTranslations("payHome");
  const { t: tp, tl, fx, L, money, err } = usePayTx();
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<Kind>(start.kind ?? "regular");
  const [from, setFrom] = useState(start.from), [to, setTo] = useState(start.to), [paidOn, setPaidOn] = useState(start.paidOn);
  const [data, setData] = useState<Preview | null>(null);
  const [off, setOff] = useState<string[] | null>(null);            // personas que no se pagan (null: las que propone el sistema)
  const [bonus, setBonus] = useState<Record<string, number>>({});
  const [pays, setPays] = useState<Record<string, number>>({});      // pago parcial: lo que se entrega ahora
  const [focus, setFocus] = useState<string | null>(null);
  const [mode, setMode] = useState("Check"), [notes, setNotes] = useState(""), [mail, setMail] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const a = kind === "bonus" ? paidOn : from, b = kind === "bonus" ? paidOn : to;

  // La cuenta se pide al cambiar fechas, tipo o día de pago
  useEffect(() => {
    if (!a || !b || !paidOn || a > b) return;
    let alive = true; setData(null); setError("");
    fetch(`/api/payroll/preview?${new URLSearchParams({ from: a, to: b, paid_on: paidOn, kind, freq: settings.frequency })}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!alive) return;
      if (!r.ok) return setError(j.error === "BAD_RANGE" ? t("eRange") : tp("cantLoad"));
      setData(j as Preview);
    }).catch(() => { if (alive) setError(tp("cantLoad")); });
    return () => { alive = false; };
  }, [a, b, paidOn, kind, settings.frequency]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => (data?.payroll.rows ?? []).filter((r) => r.member || r.crew), [data]);
  // Ya se le pagó un periodo que se cruza con este: no va marcado (para no pagar dos veces las mismas horas)
  const auto = useMemo(() => rows.filter((r) => kind !== "bonus" && (r.otherPayments.some((p) => p.kind !== "bonus") || r.status === "paid")).map((r) => r.user_id), [rows, kind]);
  const skip = off ?? auto;
  const full = (r: PayRow): Due => dueFor({
    calculated: r.calculated, deductions: r.workerType === "employee" ? data?.deductions[r.user_id] ?? [] : [], charges: kind === "bonus" ? [] : data?.charges[r.user_id] ?? [],
    paid: kind === "bonus" ? [] : r.payments, bonus: bonus[r.user_id] ?? 0, percentOnly: kind !== "regular", ss: r.workerType === "employee" && data?.cap ? { cap: data.cap, ytd: data.wages[r.user_id] ?? 0 } : null });
  const list = rows.filter((r) => !skip.includes(r.user_id)).map((r) => { const f = full(r), want = pays[r.user_id]; return { r, full: f, due: kind !== "bonus" && want != null && want > 0 && want < f.net ? partOf(f, want) : f }; });
  const going = list.filter((x) => x.due.gross > 0);
  const sum = (f: (d: Due) => number, l = going) => money2(l.reduce((x, y) => x + f(y.due), 0));
  const emp = list.filter((x) => x.r.workerType === "employee"), subs = list.filter((x) => x.r.workerType === "subcontractor");
  const tot = { pay: sum((d) => d.net), netEmp: sum((d) => d.net, going.filter((x) => x.r.workerType === "employee")), subs: sum((d) => d.net, going.filter((x) => x.r.workerType === "subcontractor")), ded: sum((d) => d.withheld), dmg: sum((d) => d.damages), er: sum((d) => d.employer), cost: sum(costOf) };

  async function confirm() {
    if (!going.length) return setError(t("eNobody"));
    setBusy(true); setError("");
    const { data: id, error: e } = await createClient().rpc("payroll_run_pay", { p_company: companyId, p_run: { kind, from: a, to: b, paid_on: paidOn, mode, notes, key },
      p_people: going.map(({ r, due }) => payBody(r, due, { bonus: bonus[r.user_id] ?? 0, kind })) });
    if (e || !id) { setBusy(false); return setError(err(e) || tp("cantLoad")); }
    let sent = "";
    if (mail) {
      const { data: ps } = await createClient().from("payroll_payments").select("id").eq("run_id", id);
      sent = await sendReceipts((ps ?? []).map((p) => p.id as string), t as never);
    }
    onDone(id as string, sent);
  }
  const next = () => {
    setError("");
    if (step === 1) { if (!a || !b || !paidOn) return setError(t("eDates")); if (a > b) return setError(t("eOrder")); if (!data) return; if (rows.every((r) => skip.includes(r.user_id))) return setError(t("eNobody")); return setStep(2); }
    if (!going.length) return setError(kind === "bonus" ? t("eBonus") : t("eNobody"));
    setStep(3);
  };

  const steps = (
    <ol className="flex gap-3 md:gap-6">{[t("s1"), t("s2"), t("s3")].map((x, i) => (
      <li key={x} aria-current={step === i + 1 ? "step" : undefined} className={`flex items-center gap-1.5 text-[13px] md:text-[14px] ${step === i + 1 ? "font-semibold text-[#0b1f3a]" : "text-slate-600"}`}>
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[12.5px] font-semibold ${step === i + 1 ? "bg-[#0b1f3a] text-white" : step > i + 1 ? "bg-[#0f766e] text-white" : "bg-[#dde4eb] text-slate-600"}`}>{step > i + 1 ? "✓" : i + 1}</span>
        <span className={step === i + 1 ? "" : "hidden md:inline"}>{x}</span></li>
    ))}</ol>
  );
  const loading = !data && !error && <p role="status" className="py-8 text-center text-[13.5px] text-slate-600">{t("calculating")}</p>;
  const account = (x: { r: PayRow; full: Due; due: Due }) => (
    <div>
      {x.r.calculated > 0 && kind !== "bonus" && <p className="pb-1 text-[12.5px] text-slate-600">{basisText(x.r, L)}</p>}
      {x.r.payments.length > 0 && kind !== "bonus" && <p className="pb-1 text-[12.5px] text-slate-600">{t("already", { amt: money(x.r.paid) })}</p>}
      <Row a={tp("gross")} v={money(x.full.gross)} />
      {x.full.items.map((i) => <Row key={i.code + i.name} a={`${i.name}${i.kind === "percent" ? ` ${i.rate}%` : ""}`} v={`−${money(i.amount)}`} neg />)}
      {x.full.capped && <p className="py-1 text-[12.5px] text-slate-600">{t("capReached")}</p>}
      {x.full.damageLines.map((i, k) => <Row key={k} a={tp("damage", { name: i.name })} v={`−${money(i.amount)}`} neg />)}
      <Row a={tp("net")} v={money(x.full.net)} big />
      {x.full.employer > 0 && <Row a={t("employer")} v={money(x.full.employer)} />}
      {kind !== "bonus" && x.full.net > 0 && <div className="mt-1.5 flex items-center justify-between gap-3"><span>{tp("youPay")}</span>
        <MoneyInput value={x.due.net} onChange={(v) => setPays((m) => ({ ...m, [x.r.user_id]: v }))} ariaLabel={`${tp("youPay")} ${x.r.name}`} left className="!h-11 font-bold" wrapClassName="w-[9rem]" /></div>}
      {x.due.net < x.full.net - 0.004 && <p className="mt-1 text-[12.5px] text-slate-700">{tp("explainPart", { left: money(money2(x.full.net - x.due.net)) })}</p>}
      {kind !== "bonus" && x.r.flagSpecs.map((f) => flagText(f, L)).map((f) => <p key={f} className="mt-1.5 rounded-lg border border-[#fcd38d] bg-[#fffbf3] px-3 py-1.5 text-[12.5px] text-[#92400e]">{f}</p>)}
    </div>
  );
  const bonusBox = (r: PayRow) => <MoneyInput value={bonus[r.user_id] ?? 0} onChange={(v) => { setBonus((m) => ({ ...m, [r.user_id]: v })); setPays((m) => { const c = { ...m }; delete c[r.user_id]; return c; }); }} ariaLabel={t("bonusOf", { name: r.name })} left className="!h-11 font-bold" wrapClassName="w-[6.75rem]" />;
  const cur = list.find((x) => x.r.user_id === focus) ?? null;

  const people = (l: typeof list, title: string, sub: boolean) => l.length > 0 && (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <h3 className="px-4 pb-2 pt-3 text-[15px] font-semibold">{title}</h3>
      <div className="hidden lg:block">
        <table className="w-full text-[14px] tabular-nums">
          <thead><tr className="bg-[#fafbfc] text-[12px] text-slate-600 [&>th]:px-2.5 [&>th]:py-2 [&>th]:font-semibold"><th className="text-left">{tl("person")}</th><th className="text-right">{tl("earned")}</th><th className="w-[7.5rem] text-left">{t("bonus")}</th>{!sub && <><th className="text-right">{tl("gross")}</th><th className="text-right">{tl("withheld")}</th></>}<th className="text-right">{t("receives")}</th></tr></thead>
          <tbody>{l.map((x) => (
            <tr key={x.r.user_id} onClick={() => setFocus(x.r.user_id)} className={`cursor-pointer border-t border-slate-100 [&>td]:px-2.5 [&>td]:py-2 ${focus === x.r.user_id ? "bg-[#f3fbf8]" : "hover:bg-[#f6fbfa]"}`}>
              <td><button type="button" className="flex items-center gap-2.5 text-left" onClick={() => setFocus(x.r.user_id)}><Who r={x.r} /><span><b className="block font-semibold">{x.r.name}</b><span className="block max-w-[11.5rem] text-[12.5px] text-slate-600">{kind === "bonus" ? tl(x.r.workerType) : basisText(x.r, L)}</span></span></button></td>
              <td className="text-right">{money(x.r.calculated)}</td><td onClick={(e) => e.stopPropagation()}>{bonusBox(x.r)}</td>
              {!sub && <><td className="text-right">{money(x.due.gross)}</td><td className="text-right text-[#be123c]">{x.due.withheld + x.due.damages > 0 ? `−${money(money2(x.due.withheld + x.due.damages))}` : "—"}</td></>}
              <td className="text-right font-bold">{money(x.due.net)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <ul className="divide-y divide-slate-100 lg:hidden">{l.map((x) => (
        <li key={x.r.user_id} className="px-4 py-3">
          <button type="button" aria-expanded={focus === x.r.user_id} onClick={() => setFocus(focus === x.r.user_id ? null : x.r.user_id)} className="flex w-full items-center gap-2.5 text-left"><Who r={x.r} size={36} />
            <span className="min-w-0 flex-1"><b className="block font-semibold">{x.r.name}</b><span className="block text-[12.5px] text-slate-600">{kind === "bonus" ? tl(x.r.workerType) : basisText(x.r, L)}</span></span>
            <span className="text-right tabular-nums"><b className="block font-bold">{money(x.due.net)}</b>{x.due.gross > x.due.net + 0.004 && <span className="block text-[12.5px] text-slate-600">{tp("ofGross", { amt: money(x.due.gross) })}</span>}</span></button>
          <div className="mt-2 flex items-center justify-between gap-3"><span className="text-slate-700">{t("bonus")}</span>{bonusBox(x.r)}</div>
          {focus === x.r.user_id && <div className="mt-2 border-t border-slate-100 pt-2">{account(x)}</div>}
        </li>
      ))}</ul>
    </section>
  );

  return (
    <PayWindow title={t("runTitle")} width={1180} onClose={onClose} busy={busy} error={error}
      cancel={step === 1 ? tp("cancel") : t("back")} onCancel={step === 1 ? undefined : () => { setError(""); setStep(step - 1); }}
      save={step < 3 ? t("next") : busy ? tp("saving") : t("confirm")} onSave={step < 3 ? next : confirm} saveOff={!data}
      foot={step === 1 ? <b className="font-semibold">{t("nPeople", { n: rows.length - rows.filter((r) => skip.includes(r.user_id)).length })}</b> : <><b className="font-semibold">{t("teamGets", { amt: money(tot.pay) })}</b><span className="block text-[12.5px] text-slate-600">{t(`k_${kind}`)} · {fx.span(a, b)}</span></>}>
      {steps}
      {step === 1 && (
        <div className="grid gap-3.5 lg:grid-cols-3">
          <White><H>{t("whatPay")}</H>
            <div role="radiogroup" aria-label={t("whatPay")}>{(["regular", "off", "bonus"] as const).map((k) => (
              <label key={k} className="flex min-h-[48px] cursor-pointer items-start gap-2.5 py-1.5"><input type="radio" name="pay-kind" checked={kind === k} onChange={() => { setKind(k); setOff(null); setPays({}); }} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0f766e]" />
                <span><b className="block font-semibold">{t(`k_${k}`)}</b><span className="block text-[12.5px] text-slate-600">{t(`kh_${k}`)}</span></span></label>))}</div></White>
          <White><H>{t("period")}</H>
            {kind !== "bonus" && <div className="mb-3 mt-1.5 flex flex-wrap gap-3"><Lbl t={t("from")} w="w-[9rem]"><DatePicker value={from} onChange={(v) => { setFrom(v); setOff(null); }} /></Lbl><Lbl t={t("to")} w="w-[9rem]"><DatePicker value={to} onChange={(v) => { setTo(v); setOff(null); }} /></Lbl></div>}
            <Lbl t={t("payDay")} w="w-[9rem]"><DatePicker value={paidOn} onChange={setPaidOn} /></Lbl>
            <p className="mt-2.5 text-[12.5px] text-slate-600">{kind === "regular" ? t("freqHint", { f: t(`f_${settings.frequency}`) }) : t("fixedHint")}</p></White>
          <White><H>{t("whoPay")}</H>{loading}
            {rows.map((r) => { const on = !skip.includes(r.user_id), dup = kind !== "bonus" && r.otherPayments.some((p) => p.kind !== "bonus");
              return (
                <label key={r.user_id} className="flex min-h-[48px] cursor-pointer items-center gap-2.5 border-t border-slate-100 py-1"><Who r={r} size={30} />
                  <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{r.name}</b><span className={`block text-[12.5px] ${dup ? "text-[#92400e]" : "text-slate-600"}`}>{dup ? t("crosses") : kind !== "bonus" && r.status === "paid" ? t("paidAlready") : tl(r.workerType)}</span></span>
                  <input type="checkbox" checked={on} onChange={() => setOff(on ? [...skip, r.user_id] : skip.filter((x) => x !== r.user_id))} className="h-5 w-5 shrink-0 accent-[#0f766e]" /></label>); })}
            {data && !rows.length && <p className="py-4 text-[13.5px] text-slate-600">{t("nobodyYet")}</p>}</White>
        </div>
      )}
      {step === 2 && (
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-3.5">{people(emp, tp("directEmployees"), false)}{people(subs, t("subs1099"), true)}</div>
          <div className="hidden w-[290px] shrink-0 lg:block"><p className="mb-2 text-[12.5px] text-slate-600">{t("tapPerson")}</p>{cur && <White><div className="mb-1 font-semibold">{cur.r.name}</div>{account(cur)}</White>}</div>
        </div>
      )}
      {step === 3 && (
        <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <White className="order-2 lg:order-none"><H>{t("nPeople", { n: going.length })}</H>
            {going.map((x) => (
              <div key={x.r.user_id} className="flex items-center gap-2.5 border-t border-slate-100 py-2"><Who r={x.r} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{x.r.name}</b><span className="block text-[12.5px] text-slate-600">{x.r.workerType === "subcontractor" ? tl("subcontractor") : x.due.gross > x.due.net + 0.004 ? t("grossLess", { g: money(x.due.gross), d: money(money2(x.due.gross - x.due.net)) }) : tl("employee")}{x.due.net < x.full.net - 0.004 ? ` · ${t("partial")}` : ""}</span></span>
                <b className="font-bold tabular-nums">{money(x.due.net)}</b></div>))}</White>
          <div className="space-y-3.5">
            <White><H>{t("summary")}</H>
              <Row a={t("netEmp")} v={money(tot.netEmp)} />{tot.subs > 0 && <Row a={tp("subcontractors")} v={money(tot.subs)} />}<Row a={tp("totalNet")} v={money(tot.pay)} big />
              {tot.ded + tot.er > 0 && <><div className="h-2" /><Row a={t("dedEmp")} v={money(tot.ded)} />{tot.er > 0 && <Row a={t("employer")} v={money(tot.er)} />}<Row a={t("leftToPay")} v={money(money2(tot.ded + tot.er))} big neg /></>}
              <div className="h-2" /><Row a={t("totalCost")} v={money(tot.cost)} big />
              {tot.dmg > 0 && <p className="text-[12.5px] text-slate-600">{t("dmgNote", { amt: money(tot.dmg) })}</p>}</White>
            <White><H hint={t("howHint")}>{t("howPay")}</H>
              <div className="flex flex-wrap gap-3"><Lbl t={tp("paidWith")} w="w-[11rem]"><SelectMenu ariaLabel={tp("paidWith")} value={mode} onChange={setMode} options={fx.payModes} /></Lbl>
                <Lbl t={tp("note")} w="min-w-[9rem] flex-1"><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tp("optional")} aria-label={tp("note")} className="h-11 w-full rounded-lg border border-[#cbd5df] bg-white px-3 text-[14px] outline-none focus:border-[#0f766e]" /></Lbl></div>
              <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-2.5"><input type="checkbox" checked={mail} onChange={() => setMail(!mail)} className="h-5 w-5 accent-[#0f766e]" />{t("mailAll")}</label></White>
          </div>
        </div>
      )}
      <p className="text-[12.5px] text-slate-600">{t("disclaimer")}</p>
    </PayWindow>
  );
}

// Manda los recibos por correo y dice qué pasó con cada quien
export async function sendReceipts(ids: string[], t: (k: string, v?: Record<string, string | number>) => string): Promise<string> {
  const r = await fetch("/api/payroll/receipts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) as { sent?: string[]; noEmail?: string[]; failed?: string[]; error?: string } : {};
  if (!r?.ok) return t(j.error === "NOT_CONFIGURED" ? "mailOff" : "mailFail");
  return [j.sent?.length ? t("mailSent", { n: j.sent.length }) : "", j.noEmail?.length ? t("mailNone", { names: j.noEmail.join(", ") }) : "", j.failed?.length ? t("mailFailed", { names: j.failed.join(", ") }) : ""].filter(Boolean).join(" ");
}

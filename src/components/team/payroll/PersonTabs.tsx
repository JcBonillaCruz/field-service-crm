"use client";

import Link from "next/link";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { Deduction } from "@/lib/deductions";
import { costOf, dedCode, dueFor, money2 } from "@/lib/payroll-net";
import { SavedPay, grossPaid, loadSavedPays } from "@/lib/payroll-settings";
import { detailPdf, subsPdf } from "@/lib/payroll-pdf";
import { OFF_SELECT, TimeOff, lastDay, offHours } from "@/lib/time-off";
import type { PdfDoc } from "@/lib/report-pdf";
import MoneyInput from "@/components/ui/MoneyInput";
import PdfViewer from "@/components/ui/PdfViewer";
import SelectMenu from "@/components/ui/SelectMenu";
import { ghostBtn } from "@/components/finances/FinBits";
import { H, NumBox, Row, White } from "@/components/team/payroll/PayWindow";
import ReceiptButtons from "@/components/team/payroll/ReceiptButtons";
import { usePayTx } from "@/components/team/payroll/usePayTx";
import { CoInfo, useDocL } from "@/components/team/payroll/useDocL";

// Lo que necesita el perfil para Descuentos e Historial (lo lee el servidor; solo dueño y manager)
export type PersonPay = { co: CoInfo; deductions: Deduction[]; rates: { ssE: number; ssR: number; mcE: number; mcR: number }; cap: number; ytd: number; year: number };
export type DedHandle = { save: () => Promise<string> }; // "" = quedó guardado
type Line = { id: number; code: string; name: string; kind: "percent" | "fixed"; amount: string; erKind: "percent" | "fixed"; er: string };
const TAXES = ["ss", "medicare", "federal", "state"];
const nn = (v: string) => Number(v) || 0;
let seq = 0;

// ---------- Descuentos: lo que se le quita, lo que paga la empresa y el ejemplo en vivo ----------
export const DeductionsTab = forwardRef<DedHandle, { companyId: string; userId: string; pay: PersonPay; isSub: boolean }>(function DeductionsTab({ companyId, userId, pay, isSub }, ref) {
  const t = useTranslations("payHome"), tl = useTranslations("payLiab");
  const { t: tt, tl: lib, money, err } = usePayTx();
  const [lines, setLines] = useState<Line[]>(() => {
    const mine = pay.deductions.map((d): Line => ({ id: ++seq, code: dedCode(d), name: d.name, kind: d.kind, amount: d.amount ? String(d.amount) : "", erKind: d.employer_amount ? d.employer_kind ?? "percent" : TAXES.includes(dedCode(d)) ? "percent" : d.kind, er: d.employer_amount ? String(d.employer_amount) : "" }));
    const taxes = TAXES.flatMap((c) => { const has = mine.filter((m) => m.code === c); return has.length ? has : [{ id: ++seq, code: c, name: tl(c as never), kind: "percent" as const, amount: "", erKind: "percent" as const, er: "" }]; });
    return [...taxes, ...mine.filter((m) => !TAXES.includes(m.code))];
  });
  const [dirty, setDirty] = useState(false), [gross, setGross] = useState(1000), [add, setAdd] = useState(false);
  const up = (id: number, p: Partial<Line>) => { setDirty(true); setLines((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x))); };
  const more = (name: string) => { setDirty(true); setAdd(false); setLines((l) => [...l, { id: ++seq, code: "other", name, kind: "fixed", amount: "", erKind: "fixed", er: "" }]); };
  const list = (): Deduction[] => lines.filter((l) => nn(l.amount) > 0 || nn(l.er) > 0).map((l) => ({ code: l.code, name: l.name.trim(), kind: l.kind, amount: nn(l.amount), employer_kind: l.erKind, employer_amount: nn(l.er) }));
  useImperativeHandle(ref, () => ({ save: async () => {
    if (!dirty || isSub) return "";
    const items = list();
    if (items.some((i) => !i.name)) return t("eName");
    if (items.some((i) => (i.kind === "percent" && i.amount > 100) || (i.employer_kind === "percent" && (i.employer_amount ?? 0) > 100))) return t("ePct");
    if (new Set(items.map((i) => i.name.toLowerCase())).size !== items.length) return t("eSame");
    const { error } = await createClient().rpc("payroll_deductions_save", { p_company: companyId, p_user: userId, p_items: items });
    if (error) return err(error);
    setDirty(false); return "";
  } }));
  if (isSub) return <White><H hint={t("subNoDedHint")}>{t("subNoDed")}</H></White>;

  const ss = pay.cap ? { cap: pay.cap, ytd: pay.ytd } : null;
  const due = dueFor({ calculated: gross, deductions: list(), charges: [], paid: [], ss });
  const amt = (l: Line) => due.items.find((i) => i.name === l.name.trim() && i.code === l.code)?.amount ?? 0;
  const noTax = !nn(lines.find((l) => l.code === "ss")?.amount ?? "") && !nn(lines.find((l) => l.code === "medicare")?.amount ?? "");
  const both = () => { setDirty(true); setLines((l) => l.map((x) => (x.code === "ss" ? { ...x, kind: "percent", amount: String(pay.rates.ssE), erKind: "percent", er: String(pay.rates.ssR) } : x.code === "medicare" ? { ...x, kind: "percent", amount: String(pay.rates.mcE), erKind: "percent", er: String(pay.rates.mcR) } : x))); };
  const noEr = !noTax && !lines.some((l) => (l.code === "ss" || l.code === "medicare") && nn(l.er));
  const erBoth = () => { setDirty(true); setLines((l) => l.map((x) => (x.code === "ss" ? { ...x, erKind: "percent", er: String(pay.rates.ssR) } : x.code === "medicare" ? { ...x, erKind: "percent", er: String(pay.rates.mcR) } : x))); };
  const kindPick = (v: "percent" | "fixed", set: (k: "percent" | "fixed") => void, label: string) => <div className="w-[4.6rem] shrink-0"><SelectMenu ariaLabel={label} value={v} onChange={(k) => set(k as "percent" | "fixed")} options={[{ value: "percent", label: "%" }, { value: "fixed", label: "$" }]} /></div>;
  const own = (l: Line) => !TAXES.includes(l.code);
  const nameOf = (l: Line) => own(l)
    ? <input value={l.name} onChange={(e) => up(l.id, { name: e.target.value })} aria-label={t("dedName")} placeholder={t("dedName")} maxLength={80} className="h-11 w-full min-w-0 rounded-[9px] border border-[#cbd5df] bg-white px-2.5 text-[14px] outline-none focus:border-[#0f766e]" />
    : <span className="font-medium">{l.name}</span>;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start">
      <div className="space-y-4">
        <White><H hint={t("dedHint")}>{t("fromEmp")}</H>
          {noTax && <button type="button" onClick={both} className="mb-2 min-h-[44px] text-left text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("useRates", { a: pay.rates.ssE, b: pay.rates.mcE })}</button>}
          {lines.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 py-2">
              <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:flex-1">{nameOf(l)}{own(l) && <button type="button" aria-label={t("removeX", { name: l.name })} onClick={() => { setDirty(true); setLines((x) => x.filter((y) => y.id !== l.id)); }} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-[#fff1f2] hover:text-[#be123c]"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>}</div>
              {kindPick(l.kind, (k) => up(l.id, { kind: k }), t("pctOrMoney", { name: l.name }))}
              <NumBox value={l.amount} onChange={(v) => up(l.id, { amount: v })} label={`${t("fromEmp")} · ${l.name}`} w="w-[6rem]" />
              <span className="ml-auto min-w-[4.5rem] sm:w-[5.5rem] text-right font-semibold tabular-nums text-[#be123c] sm:ml-0">{amt(l) > 0 ? `−${money(amt(l))}` : <span className="text-slate-600">—</span>}</span>
            </div>))}
          {add ? <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">{[t("bMedical"), t("bDental"), t("bOther")].map((b, i) => <button key={b} type="button" disabled={lines.some((l) => l.name.trim().toLowerCase() === b.toLowerCase())} onClick={() => more(i === 2 ? "" : b)} className={`${ghostBtn} !h-11`}>{b}</button>)}</div>
            : <button type="button" onClick={() => setAdd(true)} className="mt-1 min-h-[44px] text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("addDed")}</button>}
        </White>
        <White><H hint={t("erHint")}>{t("erPays")}</H>
          {noEr && <button type="button" onClick={erBoth} className="mb-2 min-h-[44px] text-left text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("useRates", { a: pay.rates.ssR, b: pay.rates.mcR })}</button>}
          {lines.filter((l) => l.code !== "federal" && l.code !== "state" || nn(l.er) > 0).map((l) => (
            <div key={l.id} className="flex items-center gap-2.5 border-t border-slate-100 py-2"><span className="min-w-0 flex-1 truncate font-medium">{l.name || t("bOther")}</span>
              {own(l) && kindPick(l.erKind, (k) => up(l.id, { erKind: k }), t("pctOrMoney", { name: l.name }))}
              <NumBox value={l.er} onChange={(v) => up(l.id, { er: v })} label={`${t("erPays")} · ${l.name}`} suf={own(l) ? undefined : l.erKind === "percent" ? "%" : "$"} w="w-[6.5rem]" /></div>))}
        </White>
      </div>
      <div className="space-y-3">
        <White><H>{t("howLooks")}</H>
          <div className="flex items-center justify-between gap-3 py-2"><span>{t("exGross")}</span><MoneyInput value={gross} onChange={setGross} ariaLabel={t("exGross")} left className="!h-11 font-bold" wrapClassName="w-[8.5rem]" /></div>
          <div className="border-t border-slate-100"><Row a={lib("gross")} v={money(due.gross)} /><Row a={lib("withheld")} v={due.withheld > 0 ? `−${money(due.withheld)}` : money(0)} neg={due.withheld > 0} /><Row a={tt("net")} v={money(due.net)} big /><Row a={t("erPays")} v={money(due.employer)} /><Row a={<b className="font-semibold">{t("yourCost")}</b>} v={money(costOf(due))} /></div>
          {pay.cap > 0 && <p className="mt-2 text-[12.5px] text-slate-600">{t("capLine", { y: String(pay.year), cap: money(pay.cap), ytd: money(pay.ytd) })}</p>}
          <p className="mt-1 text-[12.5px] text-slate-600">{t("fixedOnce")}</p></White>
        <p className="text-[12.5px] text-slate-600">{t("disclaimer")}</p>
      </div>
    </div>
  );
});

// ---------- Historial: cada pago tal como se guardó, su recibo y el resumen del año ----------
export function HistoryTab({ co, userId, isSub, name }: { co: CoInfo; userId: string; isSub: boolean; name: string }) {
  const t = useTranslations("payHome"), L = useDocL(co);
  const { t: tt, tl, fx, money } = usePayTx();
  const [pays, setPays] = useState<SavedPay[] | null>(null), [fail, setFail] = useState(false), [msg, setMsg] = useState("");
  const [year, setYear] = useState(""), [doc, setDoc] = useState<PdfDoc | null>(null);
  useEffect(() => { let on = true; loadSavedPays(createClient(), co.id, { user: userId }).then((l) => { if (on) setPays(l.reverse()); }, () => { if (on) setFail(true); }); return () => { on = false; }; }, [co.id, userId]);
  const years = useMemo(() => Array.from(new Set((pays ?? []).map((p) => p.paid_on.slice(0, 4)))).sort().reverse(), [pays]);
  const y = year || years[0] || "", list = (pays ?? []).filter((p) => p.paid_on.slice(0, 4) === y);
  const s = (f: (p: SavedPay) => number) => money2(list.reduce((a, p) => a + f(p), 0)), less = (p: SavedPay) => money2(grossPaid(p) - p.amount);
  async function summary() {
    const range = `${name} · ${y}`;
    if (!isSub) return setDoc(detailPdf(list, range, L));
    const { data } = await createClient().from("member_work_profiles").select("business_name").eq("company_id", co.id).eq("user_id", userId).maybeSingle();
    setDoc(subsPdf(list, { [userId]: (data?.business_name as string | null) ?? "" }, range, L));
  }
  if (fail) return <White><p role="alert" className="text-[#be123c]">{tt("cantLoad")}</p></White>;
  if (!pays) return <p role="status" className="py-8 text-center text-[13.5px] text-slate-600">{t("loading")}</p>;
  if (!pays.length) return <White><p className="py-5 text-center text-slate-600">{t("noPays")}</p></White>;
  const big = (k: string, v: string, neg = false) => <div><b className={`block text-[17px] font-semibold tabular-nums ${neg ? "text-[#be123c]" : ""}`}>{v}</b><span className="text-[12.5px] text-slate-600">{k}</span></div>;
  const withheld = s(less);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">{years.length > 1 && <div className="w-[7rem]"><SelectMenu ariaLabel={t("year")} value={y} onChange={setYear} options={years.map((v) => ({ value: v, label: v }))} /></div>}
        <button type="button" onClick={summary} className={`${ghostBtn} !h-11 sm:ml-auto`}>{t("yearSummary")}</button></div>
      {msg && <p role="status" className="rounded-xl border border-[#b7e4c7] bg-[#f0fbf4] px-4 py-2.5 text-[13.5px] font-medium text-[#15803d]">{msg}</p>}
      <White className="grid grid-cols-2 gap-3 sm:grid-cols-3">{isSub ? big(t("paidY", { y }), money(s((p) => p.amount))) : <>{big(t("grossY", { y }), money(s(grossPaid)))}{big(tl("withheld"), withheld > 0 ? `−${money(withheld)}` : money(0), withheld > 0)}{big(tl("net"), money(s((p) => p.amount)))}</>}</White>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="hidden w-full text-[14px] tabular-nums md:table"><thead><tr className="bg-[#fafbfc] text-[12.5px] text-slate-600 [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-semibold"><th className="text-left">{t("period")}</th><th className="text-left">{t("paidOnCol")}</th>{!isSub && <><th className="text-right">{tl("gross")}</th><th className="text-right">{tl("withheld")}</th></>}<th className="text-right">{isSub ? t("subPay") : tl("net")}</th><th /></tr></thead>
          <tbody>{list.map((p) => <tr key={p.id} className="border-t border-slate-100 [&>td]:px-4 [&>td]:py-0.5"><td className="font-semibold">{fx.spanShort(p.period_from, p.period_to)}{p.kind !== "regular" && <span className="font-normal text-slate-600"> · {t(`k_${p.kind}`)}</span>}</td><td>{fx.fmtD(p.paid_on)}</td>{!isSub && <><td className="text-right">{money(grossPaid(p))}</td><td className="text-right text-[#be123c]">{less(p) > 0 ? `−${money(less(p))}` : "—"}</td></>}<td className="text-right font-bold">{money(p.amount)}</td><td className="w-px whitespace-nowrap text-right"><ReceiptButtons co={co} pay={p} onMsg={setMsg} only="view" /></td></tr>)}</tbody></table>
        <ul className="md:hidden">{list.map((p) => <li key={p.id} className="flex items-center gap-2 border-t border-slate-100 px-4 py-2 first:border-t-0"><span className="min-w-0 flex-1"><b className="block font-semibold">{fx.spanShort(p.period_from, p.period_to)}</b><span className="block text-[12.5px] text-slate-600">{fx.fmtD(p.paid_on)}{p.kind !== "regular" ? ` · ${t(`k_${p.kind}`)}` : ""}</span></span><span className="text-right tabular-nums"><b className="block font-bold">{money(p.amount)}</b>{less(p) > 0 && <span className="block text-[12.5px] text-slate-600">{tt("ofGross", { amt: money(grossPaid(p)) })}</span>}</span><ReceiptButtons co={co} pay={p} onMsg={setMsg} only="view" /></li>)}</ul>
      </section>
      {doc && <PdfViewer doc={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

// ---------- Días libres de la persona ----------
export function OffTab({ companyId, userId, name }: { companyId: string; userId: string; name: string }) {
  const t = useTranslations("payHome"), to = useTranslations("offDash"), tk = useTranslations("sched");
  const { fx } = usePayTx();
  const [rows, setRows] = useState<TimeOff[] | null>(null), [fail, setFail] = useState(false);
  useEffect(() => { let on = true; createClient().from("team_time_off").select(OFF_SELECT).eq("company_id", companyId).eq("user_id", userId).order("starts_at", { ascending: false }).limit(200).then(({ data, error }) => { if (!on) return; if (error) setFail(true); else setRows((data ?? []) as TimeOff[]); }); return () => { on = false; }; }, [companyId, userId]);
  const day = (d: Date) => d.toLocaleDateString(fx.tag, { month: "long", day: "numeric", year: "numeric" });
  const now = Date.now();
  return (
    <White><div className="flex items-center justify-between gap-3"><H>{t("offsOf", { name: name.split(" ")[0] })}</H><Link prefetch={false} href={`/dashboard/jobs/time-off/new?tech=${userId}`} className="inline-flex min-h-[44px] items-center text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("addOff")}</Link></div>
      {fail ? <p role="alert" className="py-3 text-[#be123c]">{t("docFail")}</p> : !rows ? <p role="status" className="py-4 text-slate-600">{t("loading")}</p> : !rows.length ? <p className="border-t border-slate-100 py-4 text-slate-600">{t("noOffs")}</p>
        : rows.map((o) => { const a = new Date(o.starts_at), b = lastDay(o), same = a.toDateString() === b.toDateString(), st = new Date(o.ends_at).getTime() <= now ? "taken" : a.getTime() > now ? "pending" : "now"; return (
          <Link key={o.id} prefetch={false} href={`/dashboard/jobs/time-off/${o.id}`} className="flex items-start justify-between gap-3 border-t border-slate-100 py-2.5 hover:bg-[#f6fbfa]"><span><b className="block font-semibold">{same ? day(a) : `${day(a)} – ${day(b)}`}</b><span className="block text-[12.5px] text-slate-600">{tk(`offKind.${o.kind}` as never)} · {offHours(o, fx.tag) ?? to("allDay")}</span></span>
            <b className={`shrink-0 text-[13px] font-semibold ${st === "taken" ? "text-slate-600" : st === "now" ? "text-[#15803d]" : "text-[#b45309]"}`}>{t(`off_${st}`)}</b></Link>); })}
    </White>
  );
}

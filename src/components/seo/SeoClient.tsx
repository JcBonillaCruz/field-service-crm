"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm, confirmDelete } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import { invoiceStatus } from "@/lib/sales";
import { docLangOf } from "@/lib/doc-lang";
import { useSalesTx } from "@/i18n/useSalesTx";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { useSwipe } from "@/components/ui/useSwipe";
import { OutlineTag } from "@/components/AppIcons";
import { ACCESS_KEYS, AccessKey, AccessState, NAP_KEYS, NapKey, SeoClientFull, SeoMember, SeoNow, SeoPackage, SeoPlanData, SeoStatus, SeoTask, dayDiff, lockUntil } from "@/lib/seo";
import { ClientDot, Dots, Icon, IconName, PAGE, Ring, StateTag, TickBox, sCard, sH2, sInput, sLabel, sLink, sPri, sSec, sSub, useCopy, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import { Save, Win, useWin } from "@/components/seo/SeoWin";
import { DeleteWindow, EditWindow } from "@/components/seo/SeoClientEdit";
import { accessHow } from "@/lib/seo-portal";
import PlanBoard from "@/components/seo/PlanBoard";
import TaskWindow, { TaskPreset } from "@/components/seo/TaskWindow";
import { useMoveTask } from "@/components/seo/useTasks";
import WorkPlan, { LinkStrip } from "@/components/seo/WorkPlan";
import SeoDataTab from "@/components/seo/SeoDataTab";
import SeoLocalTab from "@/components/seo/SeoLocalTab";
import SeoStrategyTab from "@/components/seo/SeoStrategyTab";
import { ScoreRing } from "@/components/seo/ExamCharts";
import SeoSpeed from "@/components/seo/SeoSpeed";
import { usePull } from "@/components/seo/ConnectBits";
import { NowCard, useTimer } from "@/components/seo/Timer";

const TABS = ["summary", "work", "plan", "data", "local", "strategy", "billing"] as const;
type Tab = (typeof TABS)[number];
type WinName = "edit" | "delete" | "cats" | "ask" | "account" | null;
const ACT_ICON: Record<string, IconName> = { done: "check", undone: "left", waiting: "clock", nap: "store", contact: "people", category: "lock", access: "tune", package: "box", status: "tune", added: "people", ask: "eye", approved: "check", changes: "pencil", photos: "image", photos_ask: "image", quiz: "quiz", quiz_ask: "quiz", opened: "link", scan_back: "refresh" };

// =====================================================================
// Paso M.5a · Ficha del cliente: datos exactos (NAP), categorías con candado de 6 meses, accesos SIN contraseñas, su plan y sus cobros.
// =====================================================================
export default function SeoClient({ first, firstPlan, firstNow, packages, team, boss, email, tab: tabIn, speed }: { first: SeoClientFull; firstPlan: SeoPlanData; firstNow: SeoNow; packages: Pick<SeoPackage, "id" | "name">[]; team: SeoMember[]; boss: boolean; email: string; tab?: string; speed: boolean }) {
  const tc = useTranslations("common");
  const sx = useSalesTx();
  const router = useRouter();
  const [d, setD] = useState(first);
  const [wp, setWp] = useState(firstPlan);
  const [tab, setTab] = useState<Tab>(TABS.includes(tabIn as Tab) ? (tabIn as Tab) : "summary");
  const [ps, setPs] = useState(speed && tabIn === "pagespeed"); // PageSpeed ocupa la ficha completa y al volver regresa a la misma pestaña
  const [win, setWin] = useState<WinName>(null);
  const [open, setOpen] = useState<{ task: SeoTask | null; preset?: TaskPreset } | null>(null);
  const [toast, setToast] = useSeoToast();
  const f = useSeoFmt(d.today), t = f.t, c = d.client;
  const copy = useCopy(setToast);
  const turn = useRef(0);
  useEffect(() => { setD(first); setWp(firstPlan); turn.current++; }, [first, firstPlan]);
  const reload = useCallback(async () => {
    const me = ++turn.current, sb = createClient(), [a, b] = await Promise.all([sb.rpc("seo_client_get", { p_id: c.id }), sb.rpc("seo_plan_get", { p_client: c.id })]);
    if (me !== turn.current) return;
    if (!a.error && a.data) setD(a.data as SeoClientFull);
    if (!b.error && b.data) setWp(b.data as SeoPlanData);
  }, [c.id]);
  const move = useMoveTask(setToast, f.near, reload);
  const { pull } = usePull(setToast, reload); // al asignarle su ubicación de Local Falcon, llegan sus escaneos
  const tm = useTimer(c.company_id, firstNow, setToast, reload);
  const soon = useRef<ReturnType<typeof setTimeout>>();
  useLive(["seo_tasks", "seo_clients", "seo_time", "sales_docs", "seo_exams"], () => { clearTimeout(soon.current); soon.current = setTimeout(reload, 180); }); // varios avisos juntos = una sola recarga
  const pick = (x: Tab) => { setTab(x); window.history.replaceState(null, "", `/dashboard/marketing/clients/${c.id}${x === "summary" ? "" : `?tab=${x}`}`); };
  const goSpeed = (on: boolean) => { setPs(on); if (!on) return pick(tab); window.history.replaceState(null, "", `/dashboard/marketing/clients/${c.id}?tab=pagespeed`); window.scrollTo({ top: 0 }); };
  const step = (n: number) => { const i = TABS.indexOf(tab) + n; if (TABS[i]) pick(TABS[i]); };
  const swipe = useSwipe(() => step(-1), () => step(1));
  // Guarda y vuelve a pedir la ficha. Devuelve el error para que la ventana lo muestre.
  const save = useCallback(async (p: Record<string, unknown>, force = false): Promise<string | null> => {
    const { error } = await createClient().rpc("seo_client_save", { p_id: c.id, p, p_force: force });
    if (error) return error.message.includes("CATEGORY_LOCKED") ? "LOCKED" : tc("cantSave");
    setToast(t("saved")); await reload(); return null;
  }, [c.id, reload, t, tc]);
  async function onMove(x: SeoTask, s: SeoStatus) {
    const put = (y: SeoTask) => setD((o) => ({ ...o, board: o.board.map((z) => (z.id === y.id ? y : z)) }));
    put({ ...x, status: s }); put((await move(x, s)) ?? x); reload();
  }

  const month = d.today.slice(0, 7), thisMonth = d.board.filter((x) => x.month.slice(0, 7) === month), done = thisMonth.filter((x) => x.status === "done").length;
  const groups = useMemo(() => {
    const m = new Map<string, SeoTask[]>();
    for (const x of thisMonth) m.set(x.title, [...(m.get(x.title) ?? []), x]);
    return Array.from(m.entries());
  }, [thisMonth]);
  const late = d.board.some((x) => x.status !== "done" && x.status !== "waiting" && x.due < d.today), waiting = d.board.some((x) => x.status === "waiting");
  const state = c.status !== "active" ? c.status : late ? "late" : waiting ? "waiting" : thisMonth.length && done === thisMonth.length ? "finished" : c.started_on > d.today ? "future" : "ok";
  const lock = lockUntil(c.category_changed_on), locked = Boolean(lock && lock > d.today);
  const lang = docLangOf(d.customer.language), speaks = /^(es|en|span|engl)/i.test(d.customer.language || "en");
  const ownerName = team.find((m) => m.user_id === c.owner_id)?.full_name;
  const sub = d.subs.find((s) => s.id === c.subscription_id);
  const acc = (k: AccessKey): AccessState => c.access[k]?.s ?? "no";
  const names = [{ id: c.id, name: d.customer.name, active: true }];
  const row = "grid grid-cols-[88px_minmax(0,1fr)_40px] items-center gap-3 border-t border-[#edf1f3] text-[13.5px] sm:grid-cols-[104px_minmax(0,1fr)_40px]";

  const summary = (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <div className="grid min-w-0 grid-cols-1 gap-5">
        <section className={`${sCard} px-5 pb-2 pt-[18px]`}>
          <div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("nap.title")}</h2><button type="button" onClick={() => setWin("edit")} className={sLink}>{tc("edit")}</button></div><p className="mb-2 mt-0.5 text-[13px] text-[#55657a]">{t("nap.sub")}</p>
          {NAP_KEYS.map((k) => { const v = c.nap[k]; return (
            <div key={k} className={row}><span className="py-2.5 text-[#55657a]">{t(`nap.${k}`)}</span>{v ? <span className="whitespace-pre-line break-words py-2.5">{v}</span> : <button type="button" onClick={() => setWin("edit")} className="py-2.5 text-left font-medium text-[#b34a17]">{t("missing")}</button>}
              {v ? <button type="button" aria-label={t("copyX", { x: t(`nap.${k}`) })} title={t("copyX", { x: t(`nap.${k}`) })} onClick={() => copy(v)} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#0f766e] transition-colors hover:bg-[#eef3f5]"><Icon n="copy" /></button> : <span />}</div>); })}
          {(["name", "address", "phone"] as NapKey[]).every((k) => c.nap[k]) && <div className="border-t border-[#edf1f3] py-2.5"><button type="button" onClick={() => copy(NAP_KEYS.filter((k) => k !== "areas" && c.nap[k]).map((k) => c.nap[k]).join("\n"))} className={sLink}>{t("copyAll")}</button></div>}
        </section>
        <section className={`${sCard} px-5 pb-2 pt-[18px]`}>
          <div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("ed.who")}</h2><button type="button" onClick={() => setWin("edit")} className={sLink}>{tc("edit")}</button></div><p className="mb-2 mt-0.5 text-[13px] text-[#55657a]">{t("ed.whoS")}</p>
          {([["first", [d.customer.first, d.customer.last].filter(Boolean).join(" "), ""], ["phone", d.customer.phone, "tel:"], ["email", d.customer.email, "mailto:"]] as const).map(([k, v, go]) => (
            <div key={k} className={row}><span className="py-2.5 text-[#55657a]">{t(`ed.${k}`)}</span>{!v ? <button type="button" onClick={() => setWin("edit")} className="py-2.5 text-left font-medium text-[#b34a17]">{t("missing")}</button> : go ? <a href={`${go}${v}`} className="break-words py-2.5 hover:text-[#0f766e]">{v}</a> : <span className="break-words py-2.5">{v}</span>}<span /></div>))}
        </section>
        <section className={`${sCard} px-5 py-[18px]`}>
          <div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("cat.title")}</h2><button type="button" onClick={() => setWin("cats")} className={sLink}>{tc("edit")}</button></div>
          {c.categories.main ? <div className="mt-3 flex flex-wrap gap-2"><OutlineTag tone="teal">{t("cat.mainIs", { x: c.categories.main })}</OutlineTag>{c.categories.extra?.map((x) => <OutlineTag key={x} tone="gray">{x}</OutlineTag>)}</div> : <p className="mt-2 text-[13.5px] text-[#55657a]">{t("cat.empty")}</p>}
          {locked && <p className="mt-3.5 flex items-start gap-2.5 text-[13.5px]"><Icon n="lock" size={19} color="#97480c" /><span>{t.rich("cat.locked", { a: f.long(c.category_changed_on!), b: f.long(lock!), s: (x) => <strong>{x}</strong> })}</span></p>}
        </section>
        <section className={`${sCard} px-5 pb-2 pt-[18px]`}>
          <div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("acc.title")}</h2>{ACCESS_KEYS.some((k) => acc(k) === "no" || acc(k) === "asked") && <button type="button" onClick={() => setWin("ask")} className={sLink}>{t("acc.ask")}</button>}</div><p className="mb-2 mt-0.5 text-[13px] text-[#55657a]">{t("acc.sub")}</p>
          {ACCESS_KEYS.map((k) => <div key={k} className="flex min-h-[46px] items-center justify-between gap-3 border-t border-[#edf1f3] text-[13.5px]"><span className="flex min-w-0 items-center gap-2.5"><Icon n={acc(k) === "no" ? "lock" : acc(k) === "asked" ? "clock" : "check"} size={17} color={acc(k) === "no" ? "#64748b" : acc(k) === "asked" ? "#b45309" : "#17803d"} width={acc(k) === "no" || acc(k) === "asked" ? 1.8 : 2.4} /><span>{t(`acc.${k}`)}{acc(k) !== "no" && <span className={`block ${sSub}`}>{t(acc(k) === "asked" ? "acc.askedOn" : "acc.since", { day: f.short(c.access[k]!.on) })}</span>}</span></span>
            <span className="-mt-1 shrink-0"><SelectMenu size="chip" value={acc(k)} ariaLabel={t(`acc.${k}`)} options={(["no", "asked", "yes", "admin"] as AccessState[]).map((s) => ({ value: s, label: t(`acc.${s}`) }))} onChange={async (s) => { if (s !== acc(k)) { const e = await save({ access: { [k]: { s } } }); if (e) setToast(e); } }} /></span></div>)}
        </section>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-5">
        <section className={`${sCard} px-5 py-[18px]`}><div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("xa.card")}</h2>{d.audit && <Link prefetch={false} href={`/dashboard/marketing/audits?client=${c.id}`} className={sLink}>{t("xa.redoB")}</Link>}</div>
          {d.audit ? <Link prefetch={false} href={`/dashboard/marketing/audits/${d.audit.id}`} className="group mt-3 flex items-center gap-5"><ScoreRing n={d.audit.score} goal={d.audit.goal} size={92} label={t("xa.card")} /><span className="min-w-0 flex-1"><span className="block break-words text-[14.5px] font-semibold leading-[1.4] group-hover:text-[#0f766e]">{d.audit.head}</span><span className={`mt-1 block ${sSub}`}>{f.stamp(d.audit.at)} · {t("xa.cardLeft", { n: d.audit.n })}</span><span className={`mt-1 inline-block ${sLink}`}>{t("xa.cardSee")}</span></span></Link>
            : <div className="mt-2 flex flex-wrap items-center justify-between gap-3"><p className="text-[13.5px] text-[#55657a]">{t("xa.cardNone")}</p><Link prefetch={false} href={`/dashboard/marketing/audits?client=${c.id}`} className={`${sSec} max-sm:w-full`}><Icon n="search" />{t("xa.cardNew")}</Link></div>}</section>
        <section className={`${sCard} px-5 py-[18px]`}>
          <div className="flex items-center justify-between gap-3"><h2 className={sH2}>{`${t("progress")}: ${f.month(d.today)}`}</h2><button type="button" onClick={() => pick("plan")} className={sLink}>{t("seePlan")}</button></div>
          <div className="my-4 flex justify-center"><Ring size={124} done={done} n={thisMonth.length} label={t("progress")} sub={thisMonth.length ? t("nOf", { a: done, b: thisMonth.length }) : undefined} /></div>
          {groups.length ? <ul>{groups.map(([title, l]) => { const ok = l.filter((x) => x.status === "done").length, next = l.find((x) => x.status !== "done"); return (
            <li key={title}><button type="button" onClick={() => (next ?? l[0]) && setOpen({ task: next ?? l[0] })} className="group flex w-full items-center justify-between gap-3 border-t border-[#edf1f3] py-2 text-left text-[13.5px]"><span className="min-w-0 truncate group-hover:text-[#0f766e]">{title}{l[0].qty > 1 ? ` · ${l[0].qty}` : ""}</span><OutlineTag tone={ok === l.length ? "green" : next?.status === "waiting" || next?.status === "review" ? "orange" : "gray"}>{l.length > 1 ? t("nReady", { a: ok, b: l.length }) : ok ? t("st.done") : next!.status === "todo" ? f.near(next!.due) : t(`st.${next!.status}`)}</OutlineTag></button></li>); })}</ul> : <p className="text-[13.5px] text-[#55657a]">{t("noTasksMonth")}</p>}
        </section>
        <section className={`${sCard} px-5 pb-2 pt-[18px]`}><h2 className={`mb-2.5 ${sH2}`}>{t("lastT")}</h2>
          <ul>{d.activity.map((a) => <li key={a.id} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3 border-t border-[#edf1f3] py-2.5 text-[13.5px]"><Icon n={ACT_ICON[a.what] ?? "check"} size={18} color="#64748b" /><span>{t(`act.${a.what}`, { x: a.what === "status" ? t(`cs.${a.detail}`) : a.detail ?? "—", who: a.who ?? "" })}</span><span className={sSub}>{f.stamp(a.at)}</span></li>)}</ul>
          {!d.activity.length && <p className="border-t border-[#edf1f3] py-6 text-center text-[13.5px] text-[#55657a]">{t("lastEmpty")}</p>}</section>
      </div>
    </div>
  );
  const billing = (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <section className={`${sCard} px-5 py-[18px]`}><div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("monthly")}</h2><button type="button" onClick={() => setWin("account")} className={sLink}>{t("change")}</button></div>
        {sub ? <Link prefetch={false} href={`/dashboard/subscriptions/${sub.id}`} className="group mt-2 block"><span className="block text-[21px] font-semibold tabular-nums">{f.money(sub.total)} <span className="text-[13.5px] font-normal text-[#55657a]">{sub.unit === "month" && sub.every === 1 ? t("perMonth") : t("everyN", { n: sub.every, u: t(`unit.${sub.unit}`) })}</span></span><span className="block text-[13.5px]">{sub.name} · {sub.number}</span>{sub.next && sub.status === "live" && <span className={`block text-[13px] ${sub.next <= d.today ? "font-semibold text-[#b34a17]" : "text-[#55657a]"}`}>{sub.next <= d.today ? t("billNow", { day: f.near(sub.next) }) : t("nextBill", { day: f.long(sub.next) })}</span>}<span className={`mt-1.5 inline-block ${sLink} group-hover:text-[#0b1f3a]`}>{t("al.seeSub")}</span></Link>
          : <p className="mt-2 text-[13.5px] text-[#55657a]">{t("noSubYet")} <Link prefetch={false} href={`/dashboard/subscriptions/new?customer=${c.customer_id}`} className={sLink}>{t("makeSub")}</Link></p>}</section>
      <section className={`${sCard} px-5 pb-2 pt-[18px]`}><div className="mb-2.5 flex items-center justify-between gap-3"><h2 className={sH2}>{t("invoices")}</h2><Link prefetch={false} href={`/dashboard/customers/${c.customer_id}`} className={sLink}>{t("seeCustomer")}</Link></div>
        {d.invoices.length ? <ul>{d.invoices.map((i) => { const s = invoiceStatus(i, d.today); return <li key={i.id} className="border-t border-[#edf1f3]"><Link prefetch={false} href={`/dashboard/invoices/${i.id}`} className="group flex items-center gap-3 py-2.5 text-[13.5px]"><span className="min-w-0 flex-1"><span className="block truncate font-semibold group-hover:text-[#0f766e]">{i.number}</span><span className={sSub}>{f.short(i.date)}</span></span><OutlineTag tone={s.key === "paid" ? "green" : s.key === "overdue" ? "red" : s.key === "draft" || s.key === "void" ? "gray" : "teal"}>{sx.status(s)}</OutlineTag><b className="w-24 text-right font-bold tabular-nums">{f.money(i.total)}</b></Link></li>; })}</ul> : <p className="border-t border-[#edf1f3] py-6 text-center text-[13.5px] text-[#55657a]">{t("noInvoices")}</p>}</section>
    </div>
  );
  return (
    <div className={PAGE}>
      {ps ? <SeoSpeed clientId={c.id} name={d.customer.name} today={d.today} onBack={() => goSpeed(false)} onTask={(preset) => setOpen({ task: null, preset })} /> : <>
      <Link prefetch={false} href="/dashboard/marketing/clients" className="-ml-1 mb-2 inline-flex h-8 items-center gap-1 text-[13px] font-semibold text-[#55657a] hover:text-[#0b1f3a]"><Icon n="left" size={15} />{t("clients")}</Link>
      <header className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-3"><ClientDot id={c.id} name={d.customer.name} size={42} /><div className="min-w-0"><h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[20px] font-bold leading-tight tracking-tight">{d.customer.name}<StateTag s={state} /></h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{[d.package ?? t("noPackage"), t(c.started_on > d.today ? "startsDay" : "sinceDay", { day: f.long(c.started_on) }), speaks ? t(`speaks.${lang}`) : null, ownerName].filter(Boolean).join(" · ")}</p></div></div>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full"><button type="button" onClick={() => setWin("edit")} aria-label={t("ed.edit")} className={`${sSec} max-sm:w-11 max-sm:px-0`}><Icon n="pencil" /><span className="max-sm:hidden">{tc("edit")}</span></button><button type="button" onClick={() => setWin("account")} aria-label={t("account")} className={`${sSec} max-sm:w-11 max-sm:px-0`}><Icon n="tune" /><span className="max-sm:hidden">{t("account")}</span></button><Link prefetch={false} href={`/dashboard/marketing/messages?client=${c.id}`} className={`${sSec} max-sm:flex-1`}><Icon n="chat" />{t("msg.title")}</Link><Link prefetch={false} href={`/dashboard/marketing/reports/pdf?client=${c.id}`} className={`${sSec} max-sm:flex-1`}><Icon n="file" />{t("pdf.open")}</Link>{speed && <button type="button" onClick={() => goSpeed(true)} className={`${sSec} max-sm:flex-1`}><Icon n="gauge" size={18} />PageSpeed</button>}<button type="button" onClick={() => setOpen({ task: null, preset: { client_id: c.id } })} className={`${sPri} max-sm:flex-1`}><Icon n="plus" />{t("newTask")}</button></div>
      </header>
      <div role="tablist" className="-mx-4 mb-5 flex gap-6 overflow-x-auto border-b border-[#dfe6ea] px-4 sm:mx-0 sm:px-0">{TABS.map((x) => <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => pick(x)} className={`h-11 shrink-0 whitespace-nowrap border-b-[3px] text-[14px] transition-colors ${tab === x ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-transparent font-medium text-[#55657a] hover:text-[#0b1f3a]"}`}>{t(`tab.${x}`)}</button>)}</div>
      {/* En el plan el dedo cambia de columna, no de pestaña */}
      <div {...(tab === "plan" ? {} : swipe)}>
        {(tab === "summary" || tab === "work") && <LinkStrip d={wp} clientId={c.id} copy={copy} />}
        {tab === "work" ? <div className="space-y-5"><NowCard tm={tm} showClient={tm.now?.client_id !== c.id} /><div><WorkPlan d={wp} clientId={c.id} tm={tm} onOpen={(task) => setOpen({ task })} onAdd={(due) => setOpen({ task: null, preset: { client_id: c.id, due } })} onChanged={(m) => { setToast(m); reload(); }} /></div></div> : tab === "summary" ? summary : tab === "billing" ? billing : tab === "data" ? <SeoDataTab companyId={c.company_id} clientId={c.id} name={d.customer.name} today={d.today} say={setToast} onTask={(preset) => setOpen({ task: null, preset })} /> : tab === "local" ? <SeoLocalTab companyId={c.company_id} clientId={c.id} today={d.today} say={setToast} goData={() => pick("data")} onTask={(preset) => setOpen({ task: null, preset })} /> : tab === "strategy" ? <SeoStrategyTab companyId={c.company_id} clientId={c.id} today={d.today} say={setToast} goData={() => pick("data")} onMoved={reload} onTask={(id) => { const x = wp.steps.find((y) => y.id === id) ?? d.board.find((y) => y.id === id); if (x?.id) setOpen({ task: x as SeoTask }); else pick("work"); }} /> : <PlanBoard tasks={d.board} today={d.today} team={team} showClient={false} onOpen={(task) => setOpen({ task })} onMove={onMove} onAdd={(status) => setOpen({ task: null, preset: { client_id: c.id, status } })} />}
      </div>
      </>}
      {open && <TaskWindow key={open.task?.id ?? "new"} companyId={c.company_id} task={open.task} preset={open.preset} clients={names} team={team} today={d.today} onClose={() => setOpen(null)} onSaved={(m) => { setOpen(null); setToast(m); reload(); }} />}
      {win === "edit" && <EditWindow d={d} boss={boss} onDelete={() => setWin("delete")} onClose={() => setWin(null)} onSaved={async (linked) => { setToast(t(linked ? "cx.savedPull" : "saved")); await reload(); router.refresh(); if (linked) pull(c.id); }} />}
      {win === "delete" && <DeleteWindow d={d} onClose={() => setWin(null)} onGone={() => { router.push("/dashboard/marketing/clients"); router.refresh(); }} />}
      {win === "cats" && <CatWindow d={d} locked={locked} lock={lock} boss={boss} onSave={save} onClose={() => setWin(null)} />}
      {win === "ask" && <AskWindow clientId={c.id} keys={ACCESS_KEYS.filter((k) => acc(k) === "no" || acc(k) === "asked")} lang={lang} email={email} copy={copy} onSave={save} onClose={() => setWin(null)} />}
      {win === "account" && <AccountWindow d={d} packages={packages} team={team} boss={boss} onSave={save} onClose={() => setWin(null)} onGone={() => { router.push("/dashboard/marketing/clients"); router.refresh(); }} />}
      {toast}
    </div>
  );
}

function CatWindow({ d, locked, lock, boss, onSave, onClose }: { d: SeoClientFull; locked: boolean; lock: string | null; boss: boolean; onSave: Save; onClose: () => void }) {
  const f = useSeoFmt(d.today), t = f.t, tc = useTranslations("common");
  const c = d.client;
  const [main, setMain] = useState(c.categories.main ?? "");
  const [extra, setExtra] = useState<string[]>([...(c.categories.extra ?? []), ""]);
  const [on, setOn] = useState(c.category_changed_on ?? "");
  const w = useWin(onSave, onClose);
  const clean = extra.map((x) => x.trim()).filter(Boolean);
  const changed = main.trim() !== (c.categories.main ?? "") || JSON.stringify(clean) !== JSON.stringify(c.categories.extra ?? []);
  async function submit() {
    if (!main.trim()) return w.setErr(t("cat.eMain"));
    if (on && dayDiff(on, d.today) > 0) return w.setErr(t("cat.eDate"));
    const p: Record<string, unknown> = {};
    if (changed) p.categories = { main: main.trim(), extra: clean };
    if (on !== (c.category_changed_on ?? "")) p.category_changed_on = on;
    if (!Object.keys(p).length) return onClose();
    if (changed && locked) {
      if (!boss) return w.setErr(t("cat.lockedBoss", { day: f.long(lock!) }));
      if (!(await askConfirm({ title: t("cat.forceQ"), message: t("cat.forceMsg", { day: f.long(lock!) }), confirmLabel: t("cat.force"), tone: "danger" }))) return;
      const e = await w.run(p, true); if (e === "LOCKED") w.setErr(t("cat.lockedBoss", { day: f.long(lock!) }));
      return;
    }
    const e = await w.run(p); if (e === "LOCKED") w.setErr(t("cat.lockedBoss", { day: f.long(d.today) }));
  }
  return (
    <Win title={t("cat.title")} sub={t("cat.sub")} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")} onSubmit={submit}>
      {locked && <p className="flex items-start gap-2.5 rounded-xl border border-[#b45309] px-3.5 py-3 text-[13.5px]"><Icon n="lock" size={19} color="#97480c" /><span>{t.rich("cat.locked", { a: f.long(c.category_changed_on!), b: f.long(lock!), s: (x) => <strong>{x}</strong> })}</span></p>}
      <div><label htmlFor="cat-m" className={sLabel}>{t("cat.main")}</label><input id="cat-m" value={main} maxLength={120} onChange={(e) => setMain(e.target.value)} className={sInput} autoComplete="off" /></div>
      <div><p className={sLabel}>{t("cat.extra")}</p><div className="space-y-2">{extra.map((x, i) => <div key={i} className="flex gap-2"><input value={x} maxLength={120} aria-label={`${t("cat.extra")} ${i + 1}`} onChange={(e) => setExtra((l) => { const n = l.map((y, j) => (j === i ? e.target.value : y)); return n[n.length - 1].trim() && n.length < 9 ? [...n, ""] : n; })} className={sInput} autoComplete="off" />{x && <button type="button" aria-label={`${tc("delete")}: ${x}`} onClick={() => setExtra((l) => { const n = l.filter((_, j) => j !== i); return n.length ? n : [""]; })} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-[#fff1f2] hover:text-[#b4123c]"><Icon n="trash" size={18} /></button>}</div>)}</div></div>
      <div><p className={sLabel}>{t("cat.on")}</p><div className="max-w-[240px]"><DatePicker value={on} onChange={setOn} /></div><p className={`mt-1.5 ${sSub}`}>{t("cat.onHint")}</p></div>
    </Win>
  );
}

function AskWindow({ clientId, keys, lang, email, copy, onSave, onClose }: { clientId: string; keys: AccessKey[]; lang: "es" | "en"; email: string; copy: (s: string) => Promise<boolean>; onSave: Save; onClose: () => void }) {
  const t = useTranslations("seo");
  const [on, setOn] = useState<AccessKey[]>(keys);
  const w = useWin(onSave, onClose);
  // El mensaje sale en el idioma del cliente, no en el de quien lo manda
  const text = useMemo(() => {
    const es = lang === "es", how = accessHow(lang, email);
    const list = keys.filter((k) => on.includes(k)).map((k) => `• ${how[k].name}: ${how[k].how}`).join("\n\n");
    return es ? `Hola, para empezar a trabajar en tu negocio necesito que me des acceso a esto:\n\n${list}\n\nNo me mandes contraseñas: con esos pasos entro con mi propia cuenta y tú puedes quitarme el acceso cuando quieras.`
      : `Hi, to start working on your business I need access to the following:\n\n${list}\n\nPlease don't send me any passwords: with these steps I use my own account, and you can remove my access at any time.`;
  }, [keys, on, lang, email]);
  return (
    <Win title={t("acc.ask")} sub={t("acc.askSub")} onClose={onClose} busy={w.busy} err={w.err} save={t("acc.copyMark")} width={640}
      onSubmit={async () => { if (!on.length) return w.setErr(t("acc.eOne")); if (await copy(text)) { if (!(await w.run({ access: Object.fromEntries(on.map((k) => [k, { s: "asked" }])) }))) await createClient().rpc("seo_link_save", { p_client: clientId, p: { access: { keys: on, email } } }); } else w.setErr(t("copyFail")); }}>
      <div className="flex flex-wrap gap-x-6">{keys.map((k) => { const flip = () => setOn((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k])); return <span key={k} className="flex min-h-[40px] items-center gap-3.5 pl-0.5"><TickBox on={on.includes(k)} label={t(`acc.${k}`)} onClick={flip} /><button type="button" tabIndex={-1} onClick={flip} className="text-[14px] font-medium">{t(`acc.${k}`)}</button></span>; })}</div>
      <p className="whitespace-pre-wrap break-words rounded-xl border border-[#dfe6ed] bg-[#f8fafb] px-4 py-3 text-[13.5px] leading-relaxed">{text}</p>
    </Win>
  );
}

function AccountWindow({ d, packages, team, boss, onSave, onClose, onGone }: { d: SeoClientFull; packages: Pick<SeoPackage, "id" | "name">[]; team: SeoMember[]; boss: boolean; onSave: Save; onClose: () => void; onGone: () => void }) {
  const f = useSeoFmt(d.today), t = f.t, tc = useTranslations("common"), c = d.client;
  const [v, setV] = useState({ package_id: c.package_id ?? "", owner_id: c.owner_id ?? "", subscription_id: c.subscription_id ?? "", status: c.status });
  const [replan, setReplan] = useState<"now" | "next">("next");
  const w = useWin(onSave, onClose);
  const newPkg = v.package_id !== (c.package_id ?? "") && Boolean(c.package_id);
  const subs = d.subs.filter((s) => s.status === "live" || s.status === "paused" || s.id === c.subscription_id);
  function submit() {
    const p: Record<string, unknown> = {};
    if (v.package_id !== (c.package_id ?? "")) { p.package_id = v.package_id; p.replan = replan === "now"; }
    if (v.owner_id !== (c.owner_id ?? "")) p.owner_id = v.owner_id;
    if (v.subscription_id !== (c.subscription_id ?? "")) p.subscription_id = v.subscription_id;
    if (v.status !== c.status) p.status = v.status;
    if (!Object.keys(p).length) return onClose();
    w.run(p);
  }
  async function remove() {
    if (!(await confirmDelete({ title: t("delClientQ", { name: d.customer.name }), message: t("delClientMsg") }))) return;
    const { error } = await createClient().rpc("seo_client_remove", { p_id: c.id });
    if (error) return w.setErr(tc("cantSave"));
    onGone();
  }
  return (
    <Win title={t("account")} sub={d.customer.name} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")} onSubmit={submit}
      left={boss ? <button type="button" onClick={remove} aria-label={tc("delete")} className="flex h-10 w-10 items-center justify-center rounded-[11px] text-[#b91c30] transition-colors hover:bg-[#fdeef0]"><Icon n="trash" size={19} /></button> : undefined}>
      <div><label htmlFor="ac-p" className={sLabel}>{t("package")}</label><SelectMenu id="ac-p" value={v.package_id} ariaLabel={t("package")} options={[...packages.map((p) => ({ value: p.id, label: p.name })), { value: "", label: t("noPackage") }]} onChange={(package_id) => setV({ ...v, package_id })} />
        {newPkg && <div className="mt-2"><Dots label={t("package")} value={replan} options={[{ value: "next", label: t("fromNext") }, { value: "now", label: t("fromNow"), sub: t("fromNowS") }]} onChange={setReplan} /></div>}</div>
      <div><label htmlFor="ac-o" className={sLabel}>{t("ownerQ")}</label><SelectMenu id="ac-o" value={v.owner_id} ariaLabel={t("ownerQ")} options={[{ value: "", label: t("nobody") }, ...team.map((m) => ({ value: m.user_id, label: m.full_name }))]} onChange={(owner_id) => setV({ ...v, owner_id })} /></div>
      <div><label htmlFor="ac-s" className={sLabel}>{t("monthly")}</label><SelectMenu id="ac-s" value={v.subscription_id} ariaLabel={t("monthly")} options={[{ value: "", label: t("noSub") }, ...subs.map((s) => ({ value: s.id, label: `${s.number} · ${s.name}`, note: f.money(s.total) }))]} onChange={(subscription_id) => setV({ ...v, subscription_id })} /></div>
      <div><p className={sLabel}>{t("stateCol")}</p><Dots label={t("stateCol")} value={v.status} options={(["active", "paused", "ended"] as const).map((s) => ({ value: s, label: t(`cs.${s}`), color: s === "active" ? "#17803d" : s === "paused" ? "#b45309" : "#64748b" }))} onChange={(status) => setV({ ...v, status })} />{v.status !== "active" && <p className={`mt-1 ${sSub}`}>{t(subs.some((s) => s.id === v.subscription_id && s.status === "live") ? "stopHintSub" : "stopHint")}</p>}</div>
    </Win>
  );
}

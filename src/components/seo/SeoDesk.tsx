"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import { SeoAlert, SeoDeskData, SeoMember, SeoNow, SeoTask, dayDiff, lockUntil, taskName } from "@/lib/seo";
import { ClientCards, DueTag, Icon, IconName, PAGE, TickBox, Who, clientHref, sCard, sH2, sLink, sPri, sSec, sSub, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import TaskWindow, { ClientName } from "@/components/seo/TaskWindow";
import NewSeoClient from "@/components/seo/NewSeoClient";
import { useMoveTask } from "@/components/seo/useTasks";
import { NowCard, StartBtn, useTimer } from "@/components/seo/Timer";
import { useAutoPull } from "@/components/seo/ConnectBits";
import { MarketingArt } from "@/components/AppIcons";

// =====================================================================
// Paso M.5a · Mesa de trabajo: lo que toca hoy en todas las cuentas. Todo llega en una sola llamada (seo_desk).
// =====================================================================
export default function SeoDesk({ companyId, first, firstNow, team, boss, me }: { companyId: string; first: SeoDeskData; firstNow: SeoNow; team: SeoMember[]; boss: boolean; me: string }) {
  const tc = useTranslations("common");
  const router = useRouter();
  const [d, setD] = useState(first);
  const [open, setOpen] = useState<SeoTask | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useSeoToast();
  const f = useSeoFmt(d.today), t = f.t;
  const turn = useRef(0);
  useEffect(() => { setD(first); turn.current++; }, [first]);
  const reload = useCallback(async () => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_desk", { p_company: companyId });
    if (me === turn.current && !error && data) setD(data as SeoDeskData);
  }, [companyId]);
  const move = useMoveTask(setToast, f.near, reload);
  useLive(["seo_tasks", "seo_clients", "seo_packages", "sales_docs", "seo_messages"], () => reload());
  useAutoPull(companyId); // Paso M.5c: si los datos de alguien tienen más de 20 horas, se traen solos
  const tm = useTimer(companyId, firstNow, setToast, reload);
  const [allAlerts, setAllAlerts] = useState(false);
  const [saving, setSaving] = useState("");
  async function tick(x: SeoTask) {
    if (saving) return;
    setSaving(x.id);
    // Hecha = se va de la mesa (queda en el plan del mes, en "Hecho"). La que se repite solo se queda si vuelve a tocar mañana.
    const n = await move(x, "done");
    if (n) setD((o) => ({ ...o, tasks: o.tasks.flatMap((y) => (y.id !== x.id ? [y] : n.status === "done" || dayDiff(n.due, o.today) > 1 ? [] : [n])) }));
    setSaving(""); reload();
  }
  const clients: ClientName[] = d.clients.map((c) => ({ id: c.id, name: c.name, active: c.status === "active" }));
  const active = clients.filter((c) => c.active).length, c = d.counts;

  const kpis: { n: string; label: string; note?: string; href: string }[] = [
    { n: String(active), label: t("kClients"), href: "/dashboard/marketing/clients" },
    { n: String(c.today), label: t("kToday"), note: c.late ? t("kLate", { n: c.late }) : undefined, href: "/dashboard/marketing/plan" },
    { n: String(c.waiting), label: t("kWaiting"), note: c.waiting && c.waiting_days ? t("kWaitMax", { n: c.waiting_days }) : undefined, href: "/dashboard/marketing/plan?status=waiting" },
    { n: String(c.reports), label: t("kReports"), note: c.report_due ? t("kReportDue", { day: f.near(c.report_due) }) : undefined, href: "/dashboard/marketing/plan?kind=report" },
    { n: f.money(c.mrr), label: t("kMrr"), href: "/dashboard/subscriptions" },
  ];
  const alertOf = (a: SeoAlert): { icon: IconName; color: string; title: string; sub: string; act: string; href: string } => {
    if (a.k === "reply") return { icon: "chat", color: "#1f4f8f", title: t("al.reply", { x: a.client }), sub: a.detail ?? t("al.replySub"), act: t("al.answer"), href: `/dashboard/marketing/messages?client=${a.client_id}` };
    if (a.k === "overdue") return { icon: "card", color: "#a32020", title: t("al.overdue"), sub: `${a.client} · ${t("al.overdueSub", { no: a.detail ?? "", day: f.short(a.d) })}`, act: t("al.seeInvoice"), href: `/dashboard/invoices/${a.ref}` };
    if (a.k === "bill") return { icon: "card", color: "#97480c", title: t("al.bill"), sub: `${a.client} · ${t("al.billSub", { day: f.short(a.d) })}`, act: t("al.seeSub"), href: `/dashboard/subscriptions/${a.ref}` };
    if (a.k === "waiting") return { icon: "clock", color: "#97480c", title: t("al.waiting", { n: Math.max(3, dayDiff(d.today, a.d)) }), sub: `${a.client} · ${a.detail ?? ""}`, act: t("al.see"), href: `/dashboard/marketing/plan?client=${a.client_id}&status=waiting` };
    return { icon: "lock", color: "#0f766e", title: t("al.category", { day: f.long(lockUntil(a.d)!) }), sub: `${a.client} · ${t("al.categorySub", { day: f.long(a.d) })}`, act: t("al.seeClient"), href: clientHref(a.client_id) };
  };
  return (
    <div className={PAGE}>
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold tracking-tight">{t("desk")}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{t("deskSub", { day: f.full(d.today) })}</p></div>
        <div className="flex gap-2.5 max-sm:w-full">
          {active > 0 && <button type="button" onClick={() => setOpen("new")} className={`${sSec} max-sm:flex-1`}><Icon n="plus" />{t("newTask")}</button>}
          <button type="button" onClick={() => setAdding(true)} className={`${sPri} max-sm:flex-1`}><Icon n="plus" />{t("newClient")}</button>
        </div>
      </header>
      {!d.clients.length ? (
        <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><MarketingArt size={72} /><h2 className="mt-3 text-[17px] font-bold">{t("emptyT")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t("emptyS")}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5"><Link prefetch={false} href="/dashboard/marketing/packages" className={sSec}>{t("goPackages")}</Link><button type="button" onClick={() => setAdding(true)} className={sPri}>{t("newClient")}</button></div></section>
      ) : (<div className="space-y-5">
        <NowCard tm={tm} showClient />
        <section aria-label={t("desk")} className={`${sCard} grid grid-cols-2 overflow-hidden sm:grid-cols-3 lg:grid-cols-5`}>
          {kpis.map((k) => (
            <Link key={k.label} prefetch={false} href={k.href} className="-mb-px -mr-px border-b border-r border-[#edf1f3] px-[18px] py-3.5 transition-colors last:max-lg:col-span-full hover:bg-[#f7fafb] sm:last:max-lg:col-span-2">
              <span className="block text-[21px] font-semibold tabular-nums leading-tight">{k.n}</span><span className="block text-[13px] text-[#55657a]">{k.label}</span>{k.note && <span className="block text-[12.5px] font-medium text-[#b34a17]">{k.note}</span>}
            </Link>))}
        </section>
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <section className={`${sCard} px-5 pb-2 pt-[18px]`}>
            <div className="mb-2.5 flex items-center justify-between gap-3"><h2 className={sH2}>{t("forToday")}</h2><Link prefetch={false} href="/dashboard/marketing/plan" className={sLink}>{t("seeAll")}</Link></div>
            {!d.tasks.length ? <p className="border-t border-[#edf1f3] py-8 text-center text-[14px] text-[#55657a]">{t("todayEmpty")}</p> : (
              <ul>{d.tasks.map((x) => (
                <li key={x.id} className="flex items-center gap-3 border-t border-[#edf1f3] py-2.5">
                  <TickBox on={saving === x.id} disabled={saving === x.id} label={t("markDone", { name: x.title })} onClick={() => tick(x)} />
                  <button type="button" onClick={() => setOpen(x)} className="group min-w-0 flex-1 text-left"><span className={`block text-[14px] font-medium transition-colors ${saving === x.id ? "text-[#55657a] line-through" : "group-hover:text-[#0f766e]"}`}>{taskName(x)}</span><span className={`block truncate ${sSub}`}>{x.client} · {t(`kind.${x.kind}`)}</span></button>
                  <DueTag task={x} today={d.today} /><span className="max-sm:hidden"><Who id={x.assignee} team={team} /></span><StartBtn tm={tm} id={x.id} name={x.title} on={tm.now?.task_id === x.id} />
                </li>))}</ul>)}
          </section>
          <section className={`${sCard} px-5 pb-2 pt-[18px]`}>
            <h2 className={`mb-2.5 ${sH2}`}>{t("attention")}</h2>
            {!d.alerts.length ? <p className="border-t border-[#edf1f3] py-8 text-center text-[14px] text-[#55657a]">{t("attentionEmpty")}</p> : (
              <ul>{(allAlerts ? d.alerts : d.alerts.slice(0, 6)).map((a) => { const x = alertOf(a); return (
                <li key={`${a.k}-${a.ref}`} className="border-t border-[#edf1f3]"><Link prefetch={false} href={x.href} className="group flex items-center gap-3 py-3"><Icon n={x.icon} size={21} color={x.color} /><span className="min-w-0 flex-1"><span className="block text-[14px] font-medium">{x.title}</span><span className={`block sm:truncate ${sSub}`}>{x.sub}</span></span><span className={`${sLink} group-hover:text-[#0b1f3a] max-sm:hidden`}>{x.act}</span><span className="text-[#8fa1ac] sm:hidden"><Icon n="right" /></span></Link></li>); })}</ul>)}
            {!allAlerts && d.alerts.length > 6 && <button type="button" onClick={() => setAllAlerts(true)} className={`min-h-[44px] w-full border-t border-[#edf1f3] ${sLink}`}>{t("moreAlerts", { n: d.alerts.length - 6 })}</button>}
          </section>
        </div>
        {active > 0 && <section aria-label={t("clientsMonth")}><div className="mb-3 flex items-center justify-between gap-3"><h2 className={sH2}>{t("clientsMonth")}</h2><Link prefetch={false} href="/dashboard/marketing/clients" className={sLink}>{t("seeAllC")}</Link></div><ClientCards rows={d.clients.filter((x) => x.status === "active")} today={d.today} /></section>}
      </div>)}
      {open && <TaskWindow key={open === "new" ? "new" : open.id} companyId={companyId} task={open === "new" ? null : open} clients={clients} team={team} today={d.today} onClose={() => setOpen(null)} onSaved={(m) => { setOpen(null); setToast(m); reload(); }} />}
      {adding && <NewSeoClient companyId={companyId} team={team} today={d.today} boss={boss} me={me} onClose={() => setAdding(false)} onDone={(id) => { router.push(clientHref(id)); router.refresh(); }} />}
      {toast}<span className="sr-only">{saving ? tc("saving") : ""}</span>
    </div>
  );
}

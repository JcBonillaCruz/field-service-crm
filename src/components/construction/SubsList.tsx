"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { money } from "@/lib/finance-period";
import { projectCode, shortDay, todayStr } from "@/lib/construction-projects";
import { SUB_TONE, Sub, r2, subState } from "@/lib/construction-costs";
import SelectMenu from "@/components/ui/SelectMenu";
import { OutlineTag } from "@/components/AppIcons";
import { Icon, card, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.7 · Subcontratistas de todas las obras (solo dueño y manager)
//   Quién está atrasado, cuánto te cobran, cuánto ya les pagaste y la ganancia que te deja cada uno.
//   Cada renglón abre la obra en su sección de subcontratistas (ahí se editan y se registran los pagos).
// =====================================================================

export type SubRow = Sub & { paid: number; projectName: string; projectNumber: number; projectStatus: string };
const FILTERS = ["open", "late", "run", "wait", "done", "all"] as const;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function SubsList({ rows, needsSql }: { rows: SubRow[]; needsSql: boolean }) {
  const t = useTranslations("ccost");
  const today = todayStr();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("open");
  const all = useMemo(() => rows.map((s) => ({ s, st: subState(s, today) })), [rows, today]);
  const list = all.filter(({ s, st }) => {
    const open = s.projectStatus === "active" || s.projectStatus === "paused";
    if (filter === "open" && !(open && s.status !== "done")) return false;
    if (filter === "late" && st.key !== "late") return false;
    if (filter === "run" && s.status !== "run") return false;
    if (filter === "wait" && s.status !== "wait") return false;
    if (filter === "done" && s.status !== "done") return false;
    const k = fold(q.trim());
    return !k || fold(`${s.name} ${s.trade} ${s.projectName} ${s.quote_ref} ${s.invoice_ref}`).includes(k);
  }).sort((a, b) => (a.st.key === "late" ? 0 : 1) - (b.st.key === "late" ? 0 : 1) || b.st.days - a.st.days);
  const tot = list.reduce((a, { s }) => ({ cost: a.cost + s.cost, paid: a.paid + s.paid, price: a.price + s.price }), { cost: 0, paid: 0, price: 0 });
  const lateN = all.filter((x) => x.st.key === "late").length;

  if (needsSql) return <section className="px-5 py-10 text-center text-[14px] text-slate-500">{t("needsSql")}</section>;

  return (
    <section className="px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("listTitle")}</h1>
      <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("listSub")}</p>

      {rows.length === 0 ? (
        <div className={`${card} mt-4 px-5 py-8 text-center`}>
          <p className="text-[14px] font-bold text-[#0b1f3a]">{t("listEmpty")}</p>
          <p className="mt-1 text-[13px] text-[#5b6b80]">{t("listEmptyHint")}</p>
          <Link prefetch={false} href="/dashboard/construction/projects" className="mt-3 inline-block text-[13px] font-bold text-[#0f766e] hover:underline">{t("goProjects")}</Link>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-[#0f766e] sm:max-w-sm">
              <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" className="h-4 w-4 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("listSearch")} className="w-full bg-transparent text-[14px] outline-none" />
            </div>
            <div className="w-52"><SelectMenu value={filter} onChange={setFilter} ariaLabel={t("colStatus")}
              options={FILTERS.map((v) => ({ value: v, label: v === "late" ? `${t("f.late")} (${lateN})` : t(`f.${v}`) }))} /></div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3 lg:grid-cols-4">
            <div><div className={lbl}>{t("colCost")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(r2(tot.cost))}</div></div>
            <div><div className={lbl}>{t("alreadyPaid")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(r2(tot.paid))}</div></div>
            <div><div className={lbl}>{t("toPay")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#0b1f3a]">{money(Math.max(0, r2(tot.cost - tot.paid)))}</div></div>
            <div><div className={lbl}>{t("colMargin")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#047857]">{money(r2(tot.price - tot.cost))}</div></div>
          </div>

          <div className={`${card} mt-3 px-4 py-2`}>
            <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_95px_95px_90px] gap-3 py-2 text-[11px] font-bold uppercase text-[#5b6b80] xl:grid">
              <span>{t("colCompany")}</span><span>{t("project")}</span><span>{t("colPaid")}</span><span>{t("colStatus")}</span>
              <span className="text-right">{t("colCost")}</span><span className="text-right">{t("colPrice")}</span><span className="text-right">{t("colMargin")}</span>
            </div>
            {list.length === 0 && <p className="py-6 text-center text-[13px] text-[#5b6b80]">{t("listNone")}</p>}
            {list.map(({ s, st }) => {
              const margin = r2(s.price - s.cost);
              return (
                <Link prefetch={false} key={s.id} href={`/dashboard/construction/projects/${s.project_id}#subs`}
                  className="grid grid-cols-2 items-center gap-x-3 gap-y-1.5 border-t border-[#eef2f4] py-3 text-[13px] text-[#0b1f3a] transition-colors first:border-0 hover:bg-[#f7fbfa] xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_95px_95px_90px]">
                  <span className="col-span-2 min-w-0 xl:col-span-1"><b>{s.name}</b><span className="block truncate text-[11.5px] text-[#5b6b80]">{[s.trade, s.quote_ref && t("quoteShort", { n: s.quote_ref }), s.invoice_ref && t("invShort", { n: s.invoice_ref })].filter(Boolean).join(" · ") || "—"}</span></span>
                  <span className="col-span-2 min-w-0 truncate xl:col-span-1">{s.projectName}<span className="block text-[11.5px] text-[#5b6b80]">{projectCode(s.projectNumber)}{s.due_date ? ` · ${t("dueShort", { d: shortDay(s.due_date) })}` : ""}</span></span>
                  <span><b className="tabular-nums text-[#be123c]">{money(s.paid)}</b>{s.cost > 0 && <span className="text-[11px] text-[#94a3b8]"> / {money(s.cost)}</span>}</span>
                  <span><OutlineTag tone={SUB_TONE[st.key]}>{t(`state.${st.key}`, { n: st.days })}</OutlineTag></span>
                  <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colCost")}</span><b className="tabular-nums text-[#be123c]">{money(s.cost)}</b></span>
                  <span className="xl:text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colPrice")}</span><b className="tabular-nums">{money(s.price)}</b></span>
                  <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colMargin")}</span><b className="tabular-nums" style={{ color: margin >= 0 ? "#047857" : "#be123c" }}>{margin >= 0 ? money(margin) : `−${money(-margin)}`}</b></span>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

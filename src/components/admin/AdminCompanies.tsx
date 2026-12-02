"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminCompany, MODULE_ICON, accessOfRow, ago, lastSeen, moduleOf } from "@/lib/admin-data";
import { Access, Prices, lastDay } from "@/lib/billing";
import RemindLinks from "@/components/admin/RemindLinks";
import AdminIcon from "@/components/admin/AdminIcon";

type F = "all" | "attention" | "expired" | "trial" | "paying" | "courtesy";

export function StateBadge({ a }: { a: Access }) {
  const t = useTranslations("admin");
  const cls = a.state === "expired" || a.state === "suspended" ? "bg-red-50 text-red-700 ring-red-200"
    : a.state === "courtesy" ? "bg-[#e9f7f4] text-[#0f766e] ring-[#bfe6dc]"
    : a.daysLeft <= 7 ? "bg-amber-50 text-amber-800 ring-amber-200"
    : a.state === "active" ? "bg-[#eef4ff] text-[#1d4ed8] ring-[#c7d7fe]" : "bg-[#fff1e8] text-[#c2571f] ring-[#f9d2bb]";
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${cls}`}>
      {a.state === "courtesy" && <AdminIcon name="infinity" size={13} strokeWidth={2} />}
      {t(`state.${a.state}`)}{a.state === "active" ? ` · ${t(`plan.${a.plan}`)}` : ""}
    </span>
  );
}

export default function AdminCompanies({ rows, locale, prices }: { rows: AdminCompany[]; locale: string; prices: Prices }) {
  const t = useTranslations("admin");
  const [q, setQ] = useState("");
  const [f, setF] = useState<F>("all");
  const all = useMemo(() => rows.map((c) => ({ c, a: accessOfRow(c) })), [rows]);
  const test = (k: F, a: Access) => k === "attention" ? a.state !== "courtesy" && a.daysLeft <= 7
    : k === "expired" ? a.state === "expired" || a.state === "suspended"
    : k === "trial" ? a.state === "trial" || a.state === "beta"
    : k === "paying" ? a.state === "active" : k === "courtesy" ? a.state === "courtesy" : true;
  const list = all.filter(({ c, a }) => {
    const s = `${c.name} ${c.owner_email ?? ""} ${c.owner_name ?? ""} ${c.phone ?? ""} ${c.industry ?? ""}`.toLowerCase();
    return (!q || s.includes(q.toLowerCase())) && test(f, a);
  }).sort((x, y) => (x.a.state === "courtesy" ? 1 : 0) - (y.a.state === "courtesy" ? 1 : 0) || x.a.daysLeft - y.a.daysLeft);

  const chips: F[] = ["all", "attention", "trial", "paying", "courtesy", "expired"];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <label className="relative w-full sm:w-80">
          <AdminIcon name="search" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-[14.5px] outline-none focus:border-[#14a39a] focus:bg-white" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((k) => {
            const n = all.filter(({ a }) => test(k, a)).length;
            return (
              <button key={k} type="button" onClick={() => setF(k)} className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13.5px] font-medium transition-colors ${f === k ? "bg-[#0b1f3a] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {t(`filter.${k}`)}<span className={`rounded-full px-1.5 text-[11.5px] ${f === k ? "bg-white/20" : "bg-white text-slate-500"}`}>{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px] text-left text-[14px]">
          <thead className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">
            <tr className="border-b border-slate-100">
              <th className="px-5 py-3">{t("col.company")}</th>
              <th className="px-3 py-3">{t("col.status")}</th>
              <th className="px-3 py-3">{t("col.days")}</th>
              <th className="px-3 py-3">{t("col.lastUse")}</th>
              <th className="px-3 py-3">{t("col.usage")}</th>
              <th className="px-3 py-3">{t("col.paid")}</th>
              <th className="px-3 py-3">{t("col.remind")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map(({ c, a }) => (
              <tr key={c.id} className="border-b border-slate-50 transition-colors hover:bg-slate-50/80">
                <td className="px-5 py-3.5">
                  <Link href={`/admin/companies/${c.id}`} className="group flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 group-hover:bg-[#fff1e8] group-hover:text-[#e8713a]"><AdminIcon name={MODULE_ICON[moduleOf(c.industry)]} size={18} /></span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-semibold text-[#0b1f3a] group-hover:text-[#0f766e]">{c.name}{c.founder && <AdminIcon name="star" size={14} className="text-[#e8713a]" />}</span>
                      <span className="block truncate text-[12.5px] text-slate-500">{c.owner_name || "—"} · {c.owner_email || "—"}{c.phone ? ` · ${c.phone}` : ""}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-3.5"><StateBadge a={a} /></td>
                <td className="px-3 py-3.5 tabular-nums">
                  {a.state === "courtesy" ? <AdminIcon name="infinity" size={18} className="text-[#0f766e]" /> : <><span className="font-semibold">{a.daysLeft}</span>{a.until && <span className="block text-[12px] text-slate-500">{t("lastDay")} {lastDay(a.until, locale)}</span>}</>}
                </td>
                <td className="px-3 py-3.5 text-slate-600">{ago(lastSeen(c), locale)}</td>
                <td className="px-3 py-3.5 text-[13px] text-slate-600">{t("usage", { u: c.members, c: c.customers, j: c.jobs, i: c.invoices })}</td>
                <td className="px-3 py-3.5 tabular-nums">${Number(c.paid_total || 0).toLocaleString("en-US")}</td>
                <td className="px-3 py-3.5">{a.state !== "courtesy" && <RemindLinks name={c.name} phone={c.phone} access={a} prices={prices} locale={locale} compact />}</td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">{t("empty")}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

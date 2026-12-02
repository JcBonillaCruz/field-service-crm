"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminCompany, accessOfRow, ago } from "@/lib/admin-data";
import { Access, Prices, lastDay } from "@/lib/billing";
import RemindLinks from "@/components/admin/RemindLinks";

type F = "all" | "attention" | "expired" | "trial" | "paying" | "courtesy";

export function StateBadge({ a }: { a: Access }) {
  const t = useTranslations("admin");
  const cls = a.state === "expired" || a.state === "suspended" ? "bg-red-50 text-red-700 ring-red-200"
    : a.state === "courtesy" ? "bg-slate-100 text-slate-600 ring-slate-200"
    : a.daysLeft <= 7 ? "bg-amber-50 text-amber-800 ring-amber-200"
    : a.state === "active" ? "bg-[#e9f7f4] text-[#0f766e] ring-[#bfe6dc]" : "bg-sky-50 text-sky-800 ring-sky-200";
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold ring-1 ${cls}`}>{t(`state.${a.state}`)}{a.plan && a.state === "active" ? ` · ${t(`plan.${a.plan}`)}` : ""}</span>;
}

export default function AdminCompanies({ rows, locale, prices }: { rows: AdminCompany[]; locale: string; prices: Prices }) {
  const t = useTranslations("admin");
  const [q, setQ] = useState("");
  const [f, setF] = useState<F>("all");
  const list = useMemo(() => rows.map((c) => ({ c, a: accessOfRow(c) }))
    .filter(({ c, a }) => {
      const s = `${c.name} ${c.owner_email ?? ""} ${c.owner_name ?? ""} ${c.phone ?? ""}`.toLowerCase();
      if (q && !s.includes(q.toLowerCase())) return false;
      if (f === "attention") return a.state !== "courtesy" && (a.daysLeft <= 7);
      if (f === "expired") return a.state === "expired" || a.state === "suspended";
      if (f === "trial") return a.state === "trial" || a.state === "beta";
      if (f === "paying") return a.state === "active";
      if (f === "courtesy") return a.state === "courtesy";
      return true;
    })
    .sort((x, y) => (x.a.state === "courtesy" ? 1 : 0) - (y.a.state === "courtesy" ? 1 : 0) || x.a.daysLeft - y.a.daysLeft), [rows, q, f]);

  const chips: F[] = ["all", "attention", "expired", "trial", "paying", "courtesy"];
  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-[14.5px] outline-none focus:border-[#14a39a] sm:w-72" />
        <div className="flex flex-wrap gap-1.5">
          {chips.map((k) => (
            <button key={k} type="button" onClick={() => setF(k)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[13.5px] font-medium ${f === k ? "bg-[#0b1f3a] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{t(`filter.${k}`)}</button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px] text-left text-[14px]">
          <thead className="text-[12px] uppercase tracking-wide text-slate-500">
            <tr className="border-b border-slate-100">
              <th className="px-4 py-2.5 font-semibold">{t("col.company")}</th>
              <th className="px-3 py-2.5 font-semibold">{t("col.status")}</th>
              <th className="px-3 py-2.5 font-semibold">{t("col.days")}</th>
              <th className="px-3 py-2.5 font-semibold">{t("col.lastUse")}</th>
              <th className="px-3 py-2.5 font-semibold">{t("col.usage")}</th>
              <th className="px-3 py-2.5 font-semibold">{t("col.paid")}</th>
              <th className="px-3 py-2.5 font-semibold">{t("col.remind")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map(({ c, a }) => (
              <tr key={c.id} className="border-b border-slate-50 hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <Link href={`/admin/companies/${c.id}`} className="font-semibold text-[#0b1f3a] hover:text-[#0f766e] hover:underline">{c.name}</Link>
                  {c.founder && <span className="ml-2 rounded bg-[#fdf1ea] px-1.5 py-0.5 text-[11px] font-semibold text-[#c2571f]">{t("founder")}</span>}
                  <p className="text-[12.5px] text-slate-500">{c.owner_name || "—"} · {c.owner_email || "—"}{c.phone ? ` · ${c.phone}` : ""}</p>
                </td>
                <td className="px-3 py-3"><StateBadge a={a} /></td>
                <td className="px-3 py-3 tabular-nums">
                  {a.state === "courtesy" ? "∞" : <><span className="font-semibold">{a.daysLeft}</span>{a.until && <span className="block text-[12px] text-slate-500">{t("lastDay")} {lastDay(a.until, locale)}</span>}</>}
                </td>
                <td className="px-3 py-3 text-slate-600">{ago(c.last_activity ?? c.last_login, locale)}</td>
                <td className="px-3 py-3 text-[13px] text-slate-600">{t("usage", { u: c.members, c: c.customers, j: c.jobs, i: c.invoices })}</td>
                <td className="px-3 py-3 tabular-nums">${Number(c.paid_total || 0).toLocaleString("en-US")}</td>
                <td className="px-3 py-3">{a.state !== "courtesy" && <RemindLinks name={c.name} phone={c.phone} access={a} prices={prices} locale={locale} compact />}</td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">{t("empty")}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

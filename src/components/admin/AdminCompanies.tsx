"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ALL_MODULES, AdminCompany, MODULE_ICON, accessOfRow, ago, idleDays, lastSeen, moduleOf } from "@/lib/admin-data";
import { Access, lastDay, usd0 } from "@/lib/billing";
import SelectMenu from "@/components/ui/SelectMenu";
import AdminIcon from "@/components/admin/AdminIcon";
import { btn } from "@/components/admin/ui";

type F = "all" | "attention" | "trial" | "paying" | "courtesy" | "expired" | "quiet";
const TABS: F[] = ["all", "attention", "trial", "paying", "courtesy", "expired", "quiet"];
const TINT = ["bg-[#e2f3ef] text-[#0f766e]", "bg-[#e9f1fb] text-[#2f6db0]", "bg-[#fdeee6] text-[#c25a26]", "bg-[#f3eefc] text-[#6d4bb8]"];

export function StateBadge({ a }: { a: Access }) {
  const t = useTranslations("admin");
  const cls = a.state === "expired" || a.state === "suspended" ? "bg-[#fdecec] text-[#b42323]"
    : a.state === "courtesy" ? "bg-[#e2f3ef] text-[#0f766e]"
    : a.daysLeft <= 7 ? "bg-amber-50 text-amber-800"
    : a.state === "active" ? "bg-[#e9f1fb] text-[#2a5f9c]" : "bg-[#fdeee6] text-[#b4501f]";
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-bold ${cls}`}>
      {a.state === "courtesy" && <AdminIcon name="infinity" size={13} strokeWidth={2} />}
      {t(`state.${a.state}`)}{a.state === "active" ? ` · ${t(`plan.${a.plan}`)}` : ""}
    </span>
  );
}

// Paso 6.27 · Companies a todo lo ancho: pestañas con contador, vista rápida al pasar el mouse; tocar la fila abre la ficha completa
export default function AdminCompanies({ rows, locale, initialQ = "" }: { rows: AdminCompany[]; locale: string; initialQ?: string }) {
  const router = useRouter();
  const t = useTranslations("admin");
  const [q, setQ] = useState(initialQ);
  const [f, setF] = useState<F>("all");
  const [ind, setInd] = useState("all");
  const [sort, setSort] = useState("days");
  const [peek, setPeek] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const all = useMemo(() => rows.map((c, i) => ({ c, a: accessOfRow(c), tint: TINT[i % TINT.length] })), [rows]);
  const test = (k: F, c: AdminCompany, a: Access) => k === "attention" ? a.state !== "courtesy" && a.daysLeft <= 7
    : k === "expired" ? a.state === "expired" || a.state === "suspended"
    : k === "trial" ? a.state === "trial" || a.state === "beta"
    : k === "paying" ? a.state === "active" : k === "courtesy" ? a.state === "courtesy"
    : k === "quiet" ? idleDays(c) >= 7 : true;
  const list = all.filter(({ c, a }) => {
    const s = `${c.name} ${c.owner_email ?? ""} ${c.owner_name ?? ""} ${c.phone ?? ""} ${c.industry ?? ""}`.toLowerCase();
    return (!q || s.includes(q.toLowerCase())) && test(f, c, a) && (ind === "all" || moduleOf(c.industry) === ind);
  }).sort((x, y) => sort === "name" ? x.c.name.localeCompare(y.c.name)
    : sort === "recent" ? (lastSeen(y.c) ?? "").localeCompare(lastSeen(x.c) ?? "")
    : sort === "newest" ? y.c.created_at.localeCompare(x.c.created_at)
    : (x.a.state === "courtesy" ? 1 : 0) - (y.a.state === "courtesy" ? 1 : 0) || x.a.daysLeft - y.a.daysLeft);

  function exportCsv() {
    const head = ["Company", "Owner", "Email", "Phone", "Industry", "Status", "Last day", "Last active", "Users", "Customers", "Jobs", "Invoices", "Paid"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = list.map(({ c, a }) => [c.name, c.owner_name, c.owner_email, c.phone, c.industry, t(`state.${a.state}`), a.until ? lastDay(a.until, "en-US") : "", lastSeen(c) ?? "", c.members, c.customers, c.jobs, c.invoices, c.paid_total ?? 0].map(esc).join(","));
    const url = URL.createObjectURL(new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" }));
    const el = document.createElement("a"); el.href = url; el.download = "brightpro-companies.csv"; el.click(); URL.revokeObjectURL(url);
  }
  const hover = (id: string | null) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setPeek(id), id ? 350 : 80); };

  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <section className="min-w-0 flex-1 overflow-hidden rounded-[14px] border border-[#e6e9ed] bg-white">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#eef1f4] px-4 pt-4">
          <label className="flex w-full items-center gap-2 rounded-[10px] border border-[#e4e7eb] bg-[#f3f5f7] px-3 py-2 text-[13px] text-[#5b6675] focus-within:border-[#0f766e] focus-within:bg-white sm:w-72">
            <AdminIcon name="search" size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="min-w-0 flex-1 bg-transparent text-[#0b1f3a] outline-none" />
          </label>
          <div className="w-44"><SelectMenu value={ind} onChange={setInd} ariaLabel={t("module")}
            options={[{ value: "all", label: t("x.allIndustries") }, ...ALL_MODULES.map((k) => ({ value: k, label: t(`mod.${k}`) }))]} /></div>
          <div className="w-48"><SelectMenu value={sort} onChange={setSort} ariaLabel={t("x.sortBy")}
            options={(["days", "recent", "newest", "name"] as const).map((k) => ({ value: k, label: t(`x.sort.${k}`) }))} /></div>
          <button type="button" onClick={exportCsv} className={`${btn} ml-auto`}><AdminIcon name="note" size={15} />{t("x.export")}</button>
          <nav className="-mb-px flex w-full gap-1 overflow-x-auto pt-1">
            {TABS.map((k) => {
              const n = all.filter(({ c, a }) => test(k, c, a)).length;
              return (
                <button key={k} type="button" onClick={() => setF(k)}
                  className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-semibold transition-colors ${f === k ? "border-[#0f766e] text-[#0f766e]" : "border-transparent text-[#5b6675] hover:text-[#0b1f3a]"}`}>
                  {t(k === "quiet" ? "x.quiet" : `filter.${k}`)}<span className="rounded-full bg-[#f1f3f5] px-1.5 text-[11px] text-[#334155]">{n}</span>
                </button>
              );
            })}
          </nav>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-[13px]">
            <thead className="text-[11.5px] font-bold uppercase tracking-[0.04em] text-[#5b6675]">
              <tr>
                <th className="px-4 py-3">{t("col.company")}</th><th className="px-3 py-3">{t("x.owner")}</th><th className="px-3 py-3">{t("col.status")}</th>
                <th className="px-3 py-3">{t("x.access")}</th><th className="px-3 py-3">{t("x.lastActive")}</th>
                <th className="px-3 py-3 text-right">{t("x.users")}</th><th className="px-3 py-3 text-right">{t("x.jobs")}</th><th className="px-3 py-3 text-right">{t("col.paid")}</th><th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.map(({ c, a, tint }) => {
                const idle = idleDays(c);
                const pct = a.state === "courtesy" ? 100 : Math.max(4, Math.min(100, (a.daysLeft / 30) * 100));
                return (
                  <tr key={c.id} onClick={() => router.push(`/admin/companies/${c.id}`)} onMouseEnter={() => { hover(c.id); router.prefetch(`/admin/companies/${c.id}`); }} onMouseLeave={() => hover(null)}
                    className={`cursor-pointer border-t border-[#f0f2f4] transition-colors hover:bg-[#f4f9f8]`}>
                    <td className="relative px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] ${tint}`}><AdminIcon name={MODULE_ICON[moduleOf(c.industry)]} size={17} /></span>
                        <span className="min-w-0"><b className="flex items-center gap-1.5 font-bold"><Link href={`/admin/companies/${c.id}`} prefetch={false} onClick={(e) => e.stopPropagation()} className="hover:underline">{c.name}</Link>{c.founder && <AdminIcon name="star" size={13} className="text-[#e8713a]" />}</b><span className="block text-[11.5px] text-[#5b6675]">{t(`mod.${moduleOf(c.industry)}`)}</span></span>
                      </div>
                      {peek === c.id && (
                        <div className="absolute left-14 top-[52px] z-20 w-[300px] cursor-default rounded-xl border border-[#cfe9e2] bg-white p-3.5 shadow-[0_14px_34px_rgba(11,31,58,0.13)]" onClick={(e) => e.stopPropagation()}>
                          <p className="mb-2 text-[12px] font-bold text-[#0f766e]">{t("x.quickLook")}</p>
                          <div className="mb-2.5 grid grid-cols-3 gap-2 text-center">
                            {[[c.customers, "x.customers"], [c.jobs, "x.jobs"], [c.invoices, "x.invoices"]].map(([n, k]) => (
                              <div key={String(k)} className="rounded-lg bg-[#f6f7f9] p-1.5"><b className="text-[15px]">{n}</b><p className="text-[10.5px] text-[#5b6675]">{t(String(k))}</p></div>
                            ))}
                          </div>
                          <p className="text-[12px] leading-relaxed text-[#334155]">• {t("lastActivity")}: {ago(c.last_activity, locale)}<br />• {t("lastLogin")}: {ago(c.last_login, locale)}<br />• {t("x.joined")}: {new Date(c.created_at).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" })}</p>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3"><p className="font-semibold">{c.owner_name || "—"}</p><p className="max-w-[200px] truncate text-[11.5px] text-[#5b6675]">{c.owner_email || "—"}</p></td>
                    <td className="px-3 py-3"><StateBadge a={a} /></td>
                    <td className="min-w-[130px] px-3 py-3">
                      <p className="text-[12px] font-semibold">{a.state === "courtesy" ? t("x.forever") : a.until ? `${lastDay(a.until, locale)} · ${Math.max(0, a.daysLeft)}${t("d")}` : "—"}</p>
                      <div className="mt-1.5 h-[5px] rounded-full bg-[#eef1f4]"><div className="h-[5px] rounded-full" style={{ width: `${pct}%`, background: a.state === "courtesy" ? "#0f766e" : a.daysLeft <= 0 ? "#c03434" : a.daysLeft <= 14 ? "#e8713a" : "#0f766e" }} /></div>
                    </td>
                    <td className={`px-3 py-3 font-semibold ${idle > 30 ? "text-[#c03434]" : idle >= 7 ? "text-[#c25a26]" : "text-[#334155]"}`}>{ago(lastSeen(c), locale)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{c.members}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{c.jobs}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{usd0(Number(c.paid_total || 0))}</td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Link href={`/admin/companies/${c.id}/view`} prefetch={false} title={t("viewAccount")} aria-label={t("viewAccount")} className="flex h-[30px] w-[30px] items-center justify-center rounded-lg text-[#5b6675] transition-colors hover:bg-[#e2f3ef] hover:text-[#0f766e]"><AdminIcon name="eye" size={16} /></Link>
                        <Link href={`/admin/companies/${c.id}`} prefetch={false} onTouchStart={() => router.prefetch(`/admin/companies/${c.id}`)} onMouseEnter={() => router.prefetch(`/admin/companies/${c.id}`)} title={t("x.fullRecord")} aria-label={t("x.fullRecord")} className="flex h-[30px] w-[30px] items-center justify-center rounded-lg text-[#5b6675] transition-colors hover:bg-[#e2f3ef] hover:text-[#0f766e]"><AdminIcon name="open" size={16} /></Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {list.length === 0 && <tr><td colSpan={9} className="px-4 py-12 text-center text-[#5b6675]">{t("empty")}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="border-t border-[#f0f2f4] px-4 py-2.5 text-[12px] text-[#5b6675]">{t("x.tableHint")}</p>
      </section>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { intlTag } from "@/i18n/config";
import { Walkthrough } from "@/lib/walkthrough";
import { Toast } from "@/components/sales/SalesBits";

// =====================================================================
// Paso 7.2 · Jobs → Revisiones (walkthroughs): lista con buscador, cotizadas / sin cotizar
// =====================================================================
const money = (v: number) => `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function WalkArt({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="13" fill="#e9f7f4" />
      <path d="M11 23 24 12l13 11v14H11z" fill="#fff" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
      <rect x="20" y="27" width="8" height="10" rx="1.5" fill="#cdeee6" stroke="#0f766e" strokeWidth="1.6" />
      <circle cx="34" cy="33" r="7" fill="#e8713a" />
      <path d="M31 33l2.2 2.2L37.4 31" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function WalkthroughList({ rows, needsSql, saved, serviceNames }: { rows: Walkthrough[]; needsSql: boolean; saved: boolean; serviceNames: Record<string, string> }) {
  const t = useTranslations("walk");
  const tag = intlTag(useLocale());
  const router = useRouter();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "open" | "quoted">("all");
  const [toast, setToast] = useState(saved ? t("savedToast") : "");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 2800); return () => clearTimeout(tm); } }, [toast]);

  const lists = useMemo(() => {
    const s = q.trim().toLowerCase();
    const hit = (w: Walkthrough) => !s || `${w.customer_name} ${w.site_label ?? ""}`.toLowerCase().includes(s);
    const all = rows.filter(hit);
    return { all, open: all.filter((w) => !w.quote_id), quoted: all.filter((w) => w.quote_id) };
  }, [rows, q]);
  const list = lists[tab];

  async function remove(w: Walkthrough) {
    if (!(await askConfirm({ title: t("delQ", { name: w.customer_name || t("noCustomer") }), message: t("delMsg"), confirmLabel: t("delete"), tone: "danger" }))) return;
    const sb = createClient();
    const photos = w.rooms.flatMap((r) => r.photos ?? []);
    if (photos.length) await sb.storage.from("job-photos").remove(photos);
    const { error } = await sb.from("cleaning_walkthroughs").delete().eq("id", w.id);
    if (error) return setToast(t("eSave"));
    setToast(t("deleted")); router.refresh();
  }

  return (
    <div className="min-h-full bg-[#f4f6f8] px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <WalkArt />
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold tracking-tight text-[#0b1f3a] lg:text-2xl">{t("pageTitle")}</h1>
            <p className="text-[13.5px] text-slate-500">{t("pageSub")}</p>
          </div>
        </div>
        <Link prefetch={false} href="/dashboard/jobs/walkthroughs/new"
          className="group/n inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[15px] font-semibold text-white shadow-sm shadow-[#0f766e]/30 transition-all hover:-translate-y-0.5 hover:bg-[#0c5f59]">
          <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover/n:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("add")}
        </Link>
      </div>
      {needsSql && <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{t("eSql")}</p>}

      <div className="mt-5 border-b border-slate-200">
        <div role="tablist" className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(["all", "open", "quoted"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`relative shrink-0 whitespace-nowrap py-3 text-[15px] transition-colors ${tab === k ? "font-semibold text-[#0f766e]" : "text-slate-600 hover:text-[#0b1f3a]"}`}>
              {t(`tab.${k}`)}<span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11.5px] font-semibold text-slate-600">{lists[k].length}</span>
              <span className={`absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#0f766e] transition-transform duration-200 ${tab === k ? "scale-x-100" : "scale-x-0"}`} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 max-w-sm">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")}
          className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15" />
      </div>

      {list.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto w-fit"><WalkArt size={56} /></div>
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{t("empty")}</p>
          <p className="mt-1 text-[13.5px] text-slate-500">{t("emptySub")}</p>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {list.map((w) => {
            const heavy = w.rooms.filter((r) => r.level === "heavy").length;
            const done = w.rooms.filter((r) => r.level).length;
            const photos = w.rooms.reduce((a, r) => a + (r.photos?.length ?? 0), 0);
            return (
              <div key={w.id} className="group relative rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(11,31,58,0.08)]">
                <Link prefetch={false} href={`/dashboard/jobs/walkthroughs/${w.id}`} className="absolute inset-0 rounded-2xl" aria-label={w.customer_name} />
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15.5px] font-semibold text-[#0b1f3a]">{w.customer_name || t("noCustomer")}</p>
                    <p className="truncate text-[13px] text-slate-500">{w.site_label || "—"}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${w.quote_id ? "bg-[#e9f7f4] text-[#0f766e]" : "bg-[#fff6ef] text-[#c25a26]"}`}>{w.quote_id ? t("quoted") : t("notQuoted")}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-600">
                  <span className="font-medium text-[#0b1f3a]">{serviceNames[w.service] ?? w.service}</span>
                  <span>{t("reviewed", { a: done, b: w.rooms.length })}</span>
                  {heavy > 0 && <span className="text-[#be123c]">{t("nHeavy", { n: heavy })}</span>}
                  {photos > 0 && <span>{t("nPhotos", { n: photos })}</span>}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[12.5px] text-slate-500">{new Date(w.created_at).toLocaleDateString(tag, { month: "short", day: "numeric", year: "numeric" })}{w.created_by_name ? ` · ${w.created_by_name}` : ""}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-[15px] font-bold tabular-nums text-[#0b1f3a]">{money(w.suggested_total)}</span>
                    <button type="button" onClick={() => remove(w)} aria-label={t("delete")}
                      className="relative z-10 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600">
                      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
                    </button>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Toast text={toast} />
    </div>
  );
}

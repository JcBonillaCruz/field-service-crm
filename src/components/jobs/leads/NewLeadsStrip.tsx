"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { LEAD_SELECT, Lead } from "@/lib/booking";
import LeadPanel, { LeadArt, SourceBadge, useAgo, useRequested } from "@/components/jobs/leads/LeadKit";

// Paso 9.3 · Tarjeta "Nuevos leads" en el Inicio y en el Dashboard de Jobs: origen, servicio, fecha pedida y tiempo sin atender
export default function NewLeadsStrip({ companyId, className = "" }: { companyId: string; className?: string }) {
  const t = useTranslations("leads");
  const ago = useAgo();
  const requested = useRequested();
  const [rows, setRows] = useState<Lead[] | null>(null);
  const [open, setOpen] = useState<Lead | null>(null);
  useEffect(() => {
    let live = true;
    const sb = createClient();
    const load = () => sb.from("leads").select(LEAD_SELECT).eq("company_id", companyId).in("status", ["new", "contacted"]).order("created_at", { ascending: false }).limit(30)
      .then(({ data, error }) => { if (live && !error) setRows((data ?? []) as Lead[]); });
    load();
    const ch = sb.channel(`leads-strip-${companyId}`).on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `company_id=eq.${companyId}` }, () => load()).subscribe();
    const iv = setInterval(load, 120000);
    return () => { live = false; clearInterval(iv); sb.removeChannel(ch); };
  }, [companyId]);
  if (!rows || !rows.length) return null;
  const fresh = rows.filter((r) => r.status === "new");
  const show = [...fresh, ...rows.filter((r) => r.status !== "new")].slice(0, 4);
  return (
    <section aria-label={t("title")} className={`rounded-2xl border border-slate-200 bg-white px-4 py-3.5 lg:px-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link prefetch={false} href="/dashboard/jobs/leads" className="group flex min-w-0 items-center gap-3">
          <LeadArt size={40} />
          <span className="min-w-0"><span className="block truncate text-[16px] font-semibold leading-tight text-[#0b1f3a] group-hover:text-[#0f766e]">{t("stripTitle")}</span>
            <span className="block text-[12.5px] text-slate-500">{t("stripSub", { n: fresh.length, c: rows.length - fresh.length })}</span></span>
        </Link>
        <Link prefetch={false} href="/dashboard/jobs/leads" className="whitespace-nowrap text-[13.5px] font-medium text-[#0f766e] hover:underline">{t("seeAll")}</Link>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {show.map((l) => (
          <button key={l.id} type="button" onClick={() => setOpen(l)}
            className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${l.status === "new" ? "border-[#fed7aa] bg-[#fffaf6]" : "border-slate-200 bg-white"}`}>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2"><span className="truncate text-[14.5px] font-semibold text-[#0b1f3a]">{l.name}</span><SourceBadge source={l.source} /></span>
              <span className="block truncate text-[12.5px] text-slate-500">{[l.service, requested(l)].filter(Boolean).join(" · ")}</span>
            </span>
            <span className={`shrink-0 text-[12px] font-semibold ${l.status === "new" ? "text-[#c2410c]" : "text-slate-400"}`}>{ago(l.created_at)}</span>
          </button>
        ))}
      </div>
      {open && <LeadPanel lead={open} onClose={() => setOpen(null)} onChanged={(l) => setRows((r) => (r ?? []).map((x) => (x.id === l.id ? l : x)).filter((x) => x.status === "new" || x.status === "contacted"))} />}
    </section>
  );
}

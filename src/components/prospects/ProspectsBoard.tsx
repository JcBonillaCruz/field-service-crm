"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { onLive } from "@/lib/live";
import { useSalesTx } from "@/i18n/useSalesTx";
import SelectMenu from "@/components/ui/SelectMenu";
import { leadAddress } from "@/lib/booking";
import { SourceBadge, useAgo } from "@/components/jobs/leads/LeadKit";
import { OPEN_PROSPECT, PROSPECT_QUOTE_SELECT, PROSPECT_SELECT, PROSPECT_STAGES, Prospect, ProspectQuote, ProspectStage, isPending } from "@/lib/prospects";
import { ProspectPop } from "@/components/prospects/ProspectForm";
import { ProspectArt, StagePill } from "@/components/prospects/ProspectBits";

type Tab = "open" | "due" | ProspectStage | "all";
const PERIODS = ["30", "90", "365", "all"] as const;

// Paso P.2 · Prospectos: números de arriba, filtros por estado y la lista. Un clic abre su ficha.
export default function ProspectsBoard({ companyId, initial, initialQuotes, openNew }: { companyId: string; initial: Prospect[]; initialQuotes: ProspectQuote[]; openNew: boolean }) {
  const t = useTranslations("prospects");
  const sx = useSalesTx();
  const ago = useAgo();
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [quotes, setQuotes] = useState(initialQuotes);
  const [tab, setTab] = useState<Tab>("open");
  const [period, setPeriod] = useState<string>("30");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(openNew);
  useEffect(() => { setAdding(openNew); }, [openNew]);
  useEffect(() => {
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout>;
    const load = async () => {
      const [a, b] = await Promise.all([
        sb.from("leads").select(PROSPECT_SELECT).eq("company_id", companyId).order("last_activity_at", { ascending: false }).limit(2000),
        sb.from("sales_docs").select(PROSPECT_QUOTE_SELECT).eq("company_id", companyId).eq("kind", "quote").not("lead_id", "is", null).order("created_at", { ascending: false }).limit(4000)]);
      if (!a.error) setRows((a.data ?? []) as Prospect[]);
      if (!b.error) setQuotes((b.data ?? []) as ProspectQuote[]);
    };
    const off = onLive(["leads", "sales_docs"], () => { clearTimeout(tm); tm = setTimeout(load, 500); });
    return () => { clearTimeout(tm); off(); };
  }, [companyId]);

  const byLead = useMemo(() => { const m = new Map<string, ProspectQuote[]>(); quotes.forEach((x) => m.set(x.lead_id, [...(m.get(x.lead_id) ?? []), x])); return m; }, [quotes]);
  const isDue = (r: Prospect) => Boolean(r.follow_up_at && OPEN_PROSPECT.includes(r.stage) && new Date(r.follow_up_at).getTime() <= Date.now());
  // Números: "nuevos", "convertidos", "perdidos" y el porcentaje cuentan a los que LLEGARON en el periodo; pendientes y seguimiento son los de hoy
  const k = useMemo(() => {
    const from = period === "all" ? 0 : Date.now() - Number(period) * 86400000;
    const inP = rows.filter((r) => new Date(r.created_at).getTime() >= from);
    const conv = inP.filter((r) => r.stage === "converted").length;
    const stageOf = new Map(rows.map((r) => [r.id, r.stage]));
    const pend = quotes.filter((x) => isPending(x) && stageOf.get(x.lead_id) !== "converted" && stageOf.get(x.lead_id) !== "lost");
    return { fresh: inP.length, pending: pend.length, pendingSum: pend.reduce((a, x) => a + Number(x.total), 0), follow: rows.filter((r) => r.stage === "follow_up").length, conv, lost: inP.filter((r) => r.stage === "lost").length, pct: inP.length ? Math.round((conv / inP.length) * 100) : null };
  }, [rows, quotes, period]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(PROSPECT_STAGES.map((s) => [s, 0])) as Record<ProspectStage, number>;
    rows.forEach((r) => { c[r.stage]++; });
    return { ...c, all: rows.length, open: rows.filter((r) => OPEN_PROSPECT.includes(r.stage)).length, due: rows.filter(isDue).length };
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), digits = q.replace(/\D/g, "");
    return rows.filter((r) => (tab === "all" || (tab === "open" ? OPEN_PROSPECT.includes(r.stage) : tab === "due" ? isDue(r) : r.stage === tab)) &&
      ((digits.length >= 4 && (r.phone ?? "").replace(/\D/g, "").includes(digits)) || words.every((w) => [r.name, r.phone, r.email, r.service, r.note, leadAddress(r), ...(byLead.get(r.id) ?? []).map((x) => x.number)].join(" ").toLowerCase().includes(w))));
  }, [rows, tab, q, byLead]); // eslint-disable-line react-hooks/exhaustive-deps

  const cards: { k: string; v: string; sub?: string; go?: Tab }[] = [
    { k: "fresh", v: String(k.fresh) }, { k: "pending", v: String(k.pending), sub: k.pending ? sx.money(k.pendingSum) : undefined },
    { k: "follow", v: String(k.follow), go: "follow_up", sub: counts.due ? t("dueN", { n: counts.due }) : undefined },
    { k: "converted", v: String(k.conv), go: "converted" }, { k: "lost", v: String(k.lost), go: "lost" }, { k: "pct", v: k.pct === null ? "—" : `${k.pct}%` },
  ];
  const tabs: Tab[] = ["open", ...(counts.due ? ["due" as const] : []), ...PROSPECT_STAGES, "all"];
  return (
    <div className="px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3"><ProspectArt />
          <div><h1 className="text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-2xl">{t("title")}</h1><p className="text-[13.5px] text-slate-500">{t("intro")}</p></div></div>
        <div className="flex items-center gap-2">
          <div className="w-[150px]"><SelectMenu value={period} ariaLabel={t("period")} options={PERIODS.map((p) => ({ value: p, label: t(`p.${p}`) }))} onChange={setPeriod} /></div>
          <button type="button" onClick={() => setAdding(true)} className="min-h-[42px] whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d]">+ {t("newTitle")}</button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <button key={c.k} type="button" disabled={!c.go} onClick={() => c.go && setTab(c.go)} className="border-b border-r border-slate-100 px-4 py-3.5 text-left transition-colors enabled:hover:bg-[#f6fbfa]">
            <span className="block text-[24px] font-semibold leading-tight tabular-nums text-[#0b1f3a]">{c.v}</span>
            <span className="block text-[13px] font-medium text-slate-600">{t(`k.${c.k}`)}</span>
            {c.sub && <span className="block text-[12.5px] text-[#c2410c]">{c.sub}</span>}
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="-mx-4 flex flex-1 gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
          {tabs.map((x) => (
            <button key={x} type="button" onClick={() => setTab(x)} aria-pressed={tab === x}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors ${tab === x ? "bg-[#0f766e] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
              {x === "open" || x === "all" || x === "due" ? t(`tab.${x}`) : t(`st.${x}`)}<span className={`rounded-full px-1.5 text-[12px] ${tab === x ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{counts[x]}</span>
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:w-72" />
      </div>

      {list.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto w-fit"><ProspectArt size={56} /></div>
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{rows.length ? t("emptyTab") : t("empty")}</p>
          {!rows.length && <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{t("emptyText")}</p>}
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {list.slice(0, 400).map((r) => {
            const qs = byLead.get(r.id) ?? [], due = isDue(r);
            return (
              <Link key={r.id} prefetch={false} href={`/dashboard/prospects/${r.id}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-slate-100 px-4 py-3 transition-colors last:border-b-0 hover:bg-[#f6fbfa] lg:grid-cols-[minmax(0,1.300fr)_minmax(0,1.200fr)_minmax(0,1fr)_170px_110px]">
                <span className="min-w-0"><span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{r.name}</span><span className="block truncate text-[12.5px] text-slate-500">{[r.phone, r.email].filter(Boolean).join(" · ") || t("noContact")}</span></span>
                <span className="row-start-2 min-w-0 lg:row-auto"><span className="block truncate text-[13.5px] text-[#0b1f3a]">{r.service || r.form_name || "—"}</span><span className="hidden truncate text-[12.5px] text-slate-500 lg:block">{leadAddress(r)}</span></span>
                <span className="row-start-2 text-right text-[13px] text-slate-600 lg:row-auto lg:text-left">{qs.length ? <><b className="font-semibold tabular-nums text-[#0b1f3a]">{sx.money(Number(qs[0].total))}</b><span className="hidden lg:inline"> · {t("nQuotes", { n: qs.length })}</span></> : <span className="hidden text-slate-400 lg:inline">{t("noQuotes")}</span>}</span>
                <span className="col-start-2 row-start-1 flex flex-col items-end gap-1 lg:col-start-auto lg:row-auto lg:items-start"><StagePill s={r.stage} />{due && <span className="text-[12px] font-semibold text-[#c2410c]">{t("dueNow")}</span>}</span>
                <span className="hidden text-right text-[12.5px] text-slate-500 lg:block">{r.source !== "manual" ? <SourceBadge source={r.source} /> : null}<span className="block">{ago(r.last_activity_at)}</span></span>
              </Link>
            );
          })}
        </div>
      )}
      {adding && <ProspectPop companyId={companyId} onCancel={() => { setAdding(false); if (openNew) router.replace("/dashboard/prospects"); }} onSaved={(p) => { setAdding(false); router.push(`/dashboard/prospects/${p.id.slice(5)}`); }} />}
    </div>
  );
}

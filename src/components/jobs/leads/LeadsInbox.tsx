"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { LEAD_SELECT, Lead, LeadStatus, leadAddress } from "@/lib/booking";
import LeadPanel, { LeadArt, SourceBadge, StatusPill, useAgo, useRequested } from "@/components/jobs/leads/LeadKit";
import { onLive } from "@/lib/live";
import { useSubscriptionsOn } from "@/components/module-ctx";

// =====================================================================
// Paso 9.3 · Bandeja de Leads: Nuevo → Contactado → Convertido (trabajo / cotización) → Descartado
// =====================================================================
type Tab = LeadStatus | "all";
const TABS: Tab[] = ["new", "contacted", "converted", "discarded", "all"];

export default function LeadsInbox({ companyId, initial, openId, canSetup }: { companyId: string; initial: Lead[]; openId?: string; canSetup: boolean }) {
  const t = useTranslations("leads");
  const tc = useTranslations("common");
  const agency = useSubscriptionsOn(); // Paso F.1: una agencia cotiza o lo hace cliente; no agenda trabajos
  const router = useRouter();
  const ago = useAgo();
  const requested = useRequested();
  const [rows, setRows] = useState<Lead[]>(initial);
  // Paso 10.5o: si llegas desde el aviso (?lead=…), se abre la pestaña de ese lead
  const [tab, setTab] = useState<Tab>(() => { const o = initial.find((l) => l.id === openId); return o ? (o.status as Tab) : initial.some((l) => l.status === "new") ? "new" : initial.some((l) => l.status === "contacted") ? "contacted" : "all"; });
  const [hl, setHl] = useState<string | null>(openId ?? null); // el lead que late en ámbar
  const tp = useTranslations("prospects");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Lead | null>(() => initial.find((l) => l.id === openId) ?? null);

  // En vivo: si llega uno nuevo o alguien de la oficina lo atiende
  useEffect(() => {
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout>;
    const load = () => sb.from("leads").select(LEAD_SELECT).eq("company_id", companyId).neq("source", "manual").order("created_at", { ascending: false }).limit(500)
      .then(({ data, error }) => { if (!error) setRows((data ?? []) as Lead[]); });
    const off = onLive(["leads"], () => { clearTimeout(tm); tm = setTimeout(load, 400); });
    return () => { clearTimeout(tm); off(); };
  }, [companyId]);

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { new: 0, contacted: 0, converted: 0, discarded: 0, all: rows.length };
    rows.forEach((r) => { c[r.status]++; });
    return c;
  }, [rows]);
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((r) => (tab === "all" || r.status === tab) &&
      words.every((w) => [r.name, r.phone, r.email, r.service, r.form_name, r.zip, leadAddress(r)].join(" ").toLowerCase().includes(w)));
  }, [rows, tab, q]);
  const pick = (l: Lead) => { setHl(l.id); setOpen(l); router.replace(`/dashboard/jobs/leads?lead=${l.id}`, { scroll: false }); };
  // Al cerrar la ventana, el renglón sigue latiendo unos segundos para que se vea cuál era
  const closePanel = () => { setOpen(null); router.replace("/dashboard/jobs/leads", { scroll: false }); setTimeout(() => setHl(null), 4000); };
  useEffect(() => { if (openId) document.getElementById(`lead-${openId}`)?.scrollIntoView({ block: "center" }); }, [openId]);

  return (
    <div className="px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="group flex items-center gap-3">
          <LeadArt size={46} />
          <div>
            <h1 className="text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-2xl">{t("title")}</h1>
            <p className="text-[13.5px] text-slate-500">{t(agency ? "introAgency" : "intro")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
        <Link prefetch={false} href="/dashboard/prospects" className="inline-flex h-10 items-center whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d]">{tp("title")}</Link>
        <Link prefetch={false} href="/dashboard/pipeline" className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-[14px] font-semibold text-slate-700 transition-colors hover:border-[#0f766e] hover:text-[#0f766e]">{t("pipeline")}</Link>
        {canSetup && <Link prefetch={false} href="/dashboard/jobs/settings?sec=booking&back=/dashboard/jobs/leads" className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#0f766e] px-4 text-[14px] font-semibold text-[#0f766e] transition-colors hover:bg-[#f3fbf8]">{t("forms")}</Link>}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="-mx-4 flex flex-1 gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
          {TABS.map((k) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors ${tab === k ? "bg-[#0f766e] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
              {k === "all" ? tc("all") : t(`st.${k}` as never)}
              <span className={`rounded-full px-1.5 text-[12px] ${tab === k ? "bg-white/20" : k === "new" && counts.new ? "bg-[#e9f7f4] text-[#0f766e]" : "bg-slate-100 text-slate-500"}`}>{counts[k]}</span>
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:w-64" />
      </div>

      {list.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto w-fit"><LeadArt size={56} /></div>
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{rows.length ? t("emptyTab") : t("empty")}</p>
          {!rows.length && <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{t("emptyText")}</p>}
          {!rows.length && canSetup && <Link prefetch={false} href="/dashboard/jobs/settings?sec=booking&back=/dashboard/jobs/leads" className="mt-4 inline-flex h-10 items-center rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d]">{t("createForm")}</Link>}
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {list.map((l) => (
            <button key={l.id} id={`lead-${l.id}`} type="button" onClick={() => pick(l)} style={hl === l.id ? { animation: "bp-lead-hl 1.1s ease-in-out infinite" } : undefined}
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-slate-100 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[#f6fbfa] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_auto_auto] ${l.status === "new" ? "border-l-[3px] border-l-[#0f766e]" : "border-l-[3px] border-l-transparent"}`}>
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{l.name}</span>
                <span className="block truncate text-[12.5px] text-slate-500">{l.phone}{l.email ? ` · ${l.email}` : ""}</span>
              </span>
              <span className="hidden min-w-0 lg:block"><span className="block truncate text-[14px] text-[#0b1f3a]">{l.service || l.form_name}</span><span className="block truncate text-[12.5px] text-slate-500">{leadAddress(l)}</span></span>
              <span className="col-span-2 min-w-0 truncate text-[13px] text-slate-600 lg:col-span-1">{requested(l)}<span className="lg:hidden">{l.service ? ` · ${l.service}` : ""}</span></span>
              <span className="row-start-1 flex flex-col items-end gap-1 lg:row-auto lg:flex-row lg:items-center lg:gap-2"><SourceBadge source={l.source} /><span className="hidden lg:inline"><StatusPill s={l.status} /></span></span>
              <span className={`hidden w-20 text-right text-[12.5px] font-semibold lg:block ${l.status === "new" ? "text-[#0f766e]" : "text-slate-400"}`}>{ago(l.created_at)}</span>
            </button>
          ))}
        </div>
      )}

      {open && <LeadPanel lead={rows.find((r) => r.id === open.id) ?? open} onClose={closePanel} onChanged={(l) => setRows((rs) => rs.map((x) => (x.id === l.id ? l : x)))} />}
    </div>
  );
}

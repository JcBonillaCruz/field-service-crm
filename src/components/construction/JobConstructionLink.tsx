"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { normalizeProject, projectCode } from "@/lib/construction-projects";
import { orderCode, STATIONS, type Station } from "@/lib/cabinet-shop";
import SelectMenu from "@/components/ui/SelectMenu";
import { Icon } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.10 · En "Nuevo trabajo" (empresas de construcción): al escoger el cliente avisa
//   "Este cliente tiene el Proyecto X, va en la Etapa N" y/o "la orden de gabinetes CAB-000N"
//   y deja ligar el trabajo a esa etapa (o a la medición / instalación de la orden).
// =====================================================================
export type JobLink =
  | { kind: "project"; project_id: string; stage_id: string; label: string }
  | { kind: "cabinet"; order_id: string; visit: "measure" | "install"; label: string };

type ProjOpt = { id: string; label: string; stages: { id: string; name: string; status: string }[]; current: string };
type OrderOpt = { id: string; label: string; station: Station; fulfillment: string };

export default function JobConstructionLink({ customerId, value, onChange, onSuggestTitle }: {
  customerId: string | null; value: JobLink | null; onChange: (v: JobLink | null) => void; onSuggestTitle?: (title: string) => void;
}) {
  const t = useTranslations("cjobs");
  const [projects, setProjects] = useState<ProjOpt[]>([]);
  const [orders, setOrders] = useState<OrderOpt[]>([]);
  const [stagePick, setStagePick] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!customerId) { setProjects([]); setOrders([]); return; }
    let alive = true;
    const sb = createClient();
    Promise.all([
      sb.from("construction_projects").select("id, company_id, number, name, status, start_date, stages, payments, contract_amount").eq("customer_id", customerId).in("status", ["active", "paused"]).order("created_at", { ascending: false }).limit(20),
      sb.from("cabinet_orders").select("id, number, code, title, station, fulfillment").eq("customer_id", customerId).neq("station", "done").order("created_at", { ascending: false }).limit(20),
    ]).then(([pr, or]) => {
      if (!alive) return;
      setProjects((pr.error ? [] : pr.data ?? []).map((r) => {
        const p = normalizeProject(r as Record<string, unknown>);
        const cur = p.stages.find((s) => s.status === "run" || s.status === "stop") ?? p.stages.find((s) => s.status !== "done") ?? p.stages[0];
        return { id: p.id, label: `${projectCode(p.number)} · ${p.name}`, stages: p.stages.map((s) => ({ id: s.id, name: s.name, status: s.status })), current: cur?.id ?? "" };
      }));
      setOrders((or.error ? [] : or.data ?? []).map((r) => ({ id: String(r.id), label: `${String(r.code ?? "") || orderCode(Number(r.number))} · ${String(r.title)}`, station: (STATIONS.includes(r.station as Station) ? r.station : "measure") as Station, fulfillment: String(r.fulfillment) })));
    });
    return () => { alive = false; };
  }, [customerId]);

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-[#bfe7de] bg-[#f6fbfa] px-3.5 py-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#c2410c]/20 to-[#c2410c]/5 text-[#c2410c]"><Icon d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" /></span>
        <span className="min-w-0 flex-1"><b className="block truncate text-[13.5px] text-[#0b1f3a]">{value.label}</b><span className="block text-[12px] text-[#5b6b80]">{t(value.kind === "project" ? "linkedHint" : "linkedShopHint")}</span></span>
        <button type="button" onClick={() => onChange(null)} className="text-[12.5px] font-semibold text-slate-400 hover:text-[#be123c]">{t("unlink")}</button>
      </div>
    );
  }
  if (!projects.length && !orders.length) return null;

  const stageLabel = (p: ProjOpt, sid: string) => { const i = p.stages.findIndex((s) => s.id === sid); return i >= 0 ? t("stageN", { n: i + 1, name: p.stages[i].name }) : ""; };
  return (
    <div className="flex flex-col gap-2">
      {projects.map((p) => {
        const sid = stagePick[p.id] ?? p.current;
        return (
          <div key={p.id} className="rounded-xl border border-[#e3e9ec] bg-white p-3">
            <p className="text-[13px] text-[#0b1f3a]"><b>{t("hasProject", { name: p.label })}</b>{p.current && <span className="text-[#5b6b80]"> · {t("goesIn", { stage: stageLabel(p, p.current) })}</span>}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="min-w-[14rem] flex-1"><SelectMenu value={sid} onChange={(v) => setStagePick({ ...stagePick, [p.id]: v })} ariaLabel={t("stage")}
                options={p.stages.map((s, i) => ({ value: s.id, label: `${t("stageN", { n: i + 1, name: s.name })}${s.status === "done" ? ` · ${t("doneShort")}` : ""}` }))} /></div>
              <button type="button" onClick={() => { const label = `${p.label} · ${stageLabel(p, sid)}`; onChange({ kind: "project", project_id: p.id, stage_id: sid, label }); onSuggestTitle?.(stageLabel(p, sid)); }}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#0f766e] bg-[#0f766e] px-3.5 text-[13px] font-bold text-white transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e]">
                <Icon d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />{t("link")}</button>
            </div>
          </div>
        );
      })}
      {orders.map((o) => (
        <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e3e9ec] bg-white p-3">
          <p className="min-w-0 flex-1 text-[13px] text-[#0b1f3a]"><b>{t("hasOrder", { name: o.label })}</b></p>
          {(["measure", "install"] as const).map((v) => (
            <button key={v} type="button" onClick={() => { onChange({ kind: "cabinet", order_id: o.id, visit: v, label: `${o.label} · ${t(`kind.${v}`)}` }); onSuggestTitle?.(`${t(`kind.${v}`)} · ${o.label}`); }}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#d5dee3] bg-white px-3 text-[12.5px] font-bold text-[#0b1f3a] transition-colors hover:border-[#14a39a] hover:bg-[#e9f7f4] hover:text-[#0f766e]">
              {t(`kind.${v}`)}</button>
          ))}
        </div>
      ))}
    </div>
  );
}

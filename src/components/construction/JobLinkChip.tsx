"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { normalizeProject, projectCode } from "@/lib/construction-projects";
import { orderCode } from "@/lib/cabinet-shop";

// =====================================================================
// Paso C.10 · En el detalle del trabajo: a qué proyecto + etapa (u orden del taller) pertenece.
//   Toca la etiqueta → vas al proyecto / la orden. Si el trabajo no está ligado, no se ve nada.
// =====================================================================
export default function JobLinkChip({ jobId }: { jobId: string }) {
  const t = useTranslations("cjobs");
  const [x, setX] = useState<{ href: string; label: string } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = createClient();
      const { data: j, error } = await sb.from("jobs").select("construction_project_id, construction_stage_id, cabinet_order_id, cabinet_visit").eq("id", jobId).maybeSingle();
      if (error || !j || !alive) return;
      if (j.construction_project_id) {
        const { data: r } = await sb.from("construction_projects").select("id, company_id, number, name, start_date, stages, payments, contract_amount").eq("id", j.construction_project_id).maybeSingle();
        if (!r || !alive) return;
        const p = normalizeProject(r as Record<string, unknown>);
        const i = p.stages.findIndex((s) => s.id === j.construction_stage_id);
        setX({ href: `/dashboard/construction/projects/${p.id}#stages`, label: `${projectCode(p.number)} · ${i >= 0 ? t("stageN", { n: i + 1, name: p.stages[i].name }) : p.name}` });
      } else if (j.cabinet_order_id) {
        const { data: o } = await sb.from("cabinet_orders").select("id, number, code").eq("id", j.cabinet_order_id).maybeSingle();
        if (!o || !alive) return;
        setX({ href: `/dashboard/construction/shop/${o.id}#visits`, label: `${String(o.code ?? "") || orderCode(Number(o.number))} · ${t(`kind.${j.cabinet_visit === "install" ? "install" : "measure"}`)}` });
      }
    })();
    return () => { alive = false; };
  }, [jobId, t]);
  if (!x) return null;
  return (
    <Link prefetch={false} href={x.href} className="inline-flex items-center gap-1 rounded-[10px] border-[1.5px] border-[#e8713a] px-2.5 py-[2px] text-[11.5px] font-bold text-[#c2410c] transition-transform hover:-translate-y-px">
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" /></svg>
      {x.label}
    </Link>
  );
}

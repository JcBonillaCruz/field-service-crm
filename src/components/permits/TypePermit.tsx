"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";
import { JobType } from "@/lib/jobs";
import { PERMIT_KINDS } from "@/lib/permits";

// Paso M.0b · En cada tipo de trabajo: ¿lleva permiso?, de qué clase y cuánto cobra normalmente la ciudad
export default function TypePermit({ t: type, companyId, cost, ready, onType, onSaved, onError }: {
  t: JobType; companyId: string; cost: number | null | undefined; ready: boolean; onType: (p: Partial<JobType>) => void; onSaved: () => void; onError: () => void;
}) {
  const t = useTranslations("permits");
  const need = type.permit ?? "no";
  const [v, setV] = useState("");
  useEffect(() => { if (ready) setV(cost != null ? String(cost) : ""); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    const n = v === "" ? null : Number(v);
    if (!ready || n === (cost ?? null) || (n !== null && !Number.isFinite(n))) return;
    const { error } = await createClient().from("job_type_permit_costs").upsert({ job_type_id: type.id, company_id: companyId, cost: n });
    if (error) onError(); else onSaved();
  }
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pl-1 pt-2.5">
      <span className="text-[13px] font-medium text-slate-700">{t("typeQ")}</span>
      <span className="inline-flex rounded-lg bg-slate-100 p-0.5" role="radiogroup" aria-label={t("typeQ")}>
        {(["yes", "no", "depends"] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={need === k} onClick={() => need !== k && onType({ permit: k })} className={`h-8 rounded-md px-3 text-[13px] font-semibold ${need === k ? "bg-[#0b1f3a] text-white" : "text-slate-700 hover:bg-white"}`}>{t(k)}</button>)}
      </span>
      {need !== "no" && <>
        <span className="w-44"><SelectMenu size="sm" value={type.permit_kind ?? "building"} ariaLabel={t("kindLabel")} options={PERMIT_KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))} onChange={(k) => onType({ permit_kind: k })} /></span>
        <label className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[13px] text-slate-600 focus-within:border-[#0b1f3a] focus-within:bg-white">{t("normalCost")} $
          <input inputMode="decimal" value={v} disabled={!ready} onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))} onBlur={save} placeholder="0" className="w-14 bg-transparent font-semibold text-[#0b1f3a] outline-none" /></label>
      </>}
    </div>
  );
}

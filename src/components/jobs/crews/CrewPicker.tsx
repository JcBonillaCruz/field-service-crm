"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import { CrewWithMembers, loadCrews } from "@/lib/crews";
import SelectMenu from "@/components/ui/SelectMenu";

// =====================================================================
// Paso 7.4 · Selector de cuadrilla (Nuevo trabajo, Limpiezas recurrentes).
// Solo empresas de Limpieza que ya tienen cuadrillas; si no, no aparece nada.
// =====================================================================
export function useCrews(companyId: string) {
  const [crews, setCrews] = useState<CrewWithMembers[]>([]);
  useEffect(() => {
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      const r = await loadCrews(sb, companyId);
      if (alive) setCrews(r.crews.filter((x) => x.is_active));
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId]);
  return crews;
}

export function CrewPicker({ crews, value, onChange }: { crews: CrewWithMembers[]; value: string; onChange: (id: string) => void }) {
  const t = useTranslations("crews");
  const cur = crews.find((c) => c.id === value);
  return (
    <div className="max-w-sm">
      <SelectMenu value={value} onChange={onChange} ariaLabel={t("pick")}
        options={[{ value: "", label: t("noCrew") }, ...crews.map((c) => ({ value: c.id, label: c.name }))]} />
      <p className="mt-1 text-[12px] text-slate-400">{cur ? t("pickedHint", { n: cur.members.filter((m) => m.is_active).length }) : t("pickHint")}</p>
    </div>
  );
}

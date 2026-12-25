"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { FormDef, Ranges, mergeRanges } from "@/lib/job-forms";
import { healConditions } from "@/lib/form-builder";

// Paso M.1b · Formularios de la compañía: leer, guardar, restaurar y borrar
const COLS = "id, base, name, icon, steps";
export function useFormDefs(companyId: string) {
  const [defs, setDefs] = useState<FormDef[] | null>(null);
  const [ranges, setRanges] = useState<Ranges>(() => mergeRanges(null));
  const reload = useCallback(async () => {
    const { data } = await createClient().from("job_form_defs").select(COLS).eq("company_id", companyId).order("created_at");
    setDefs((data ?? []) as FormDef[]);
  }, [companyId]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    createClient().from("job_settings").select("tuneup_ranges").eq("company_id", companyId).maybeSingle()
      .then(({ data }) => setRanges(mergeRanges((data as { tuneup_ranges?: unknown } | null)?.tuneup_ranges)));
  }, [companyId]);
  return { defs: defs ?? [], ready: defs !== null, ranges, reload };
}

export async function saveFormDef(companyId: string, d: FormDef): Promise<{ def?: FormDef; error?: string }> {
  const sb = createClient();
  const row = { name: d.name.trim(), icon: d.icon, steps: healConditions(d.steps), updated_at: new Date().toISOString() };
  const q = d.id ? sb.from("job_form_defs").update(row).eq("id", d.id) : sb.from("job_form_defs").insert({ ...row, company_id: companyId, base: d.base });
  const { data, error } = await q.select(COLS).maybeSingle();
  return error || !data ? { error: error?.message ?? "NO_ACCESS" } : { def: data as FormDef };
}
// Borrar uno propio (sus tipos pasan al formulario de trabajo) o regresar uno de BrightPro a como venía
export async function dropFormDef(d: FormDef): Promise<string | null> {
  const sb = createClient();
  if (!d.base) {
    const { error } = await sb.from("job_types").update({ form_kind: "work", form_def_id: null }).eq("form_def_id", d.id);
    if (error) return error.message;
  }
  const { error } = await sb.from("job_form_defs").delete().eq("id", d.id);
  return error?.message ?? null;
}

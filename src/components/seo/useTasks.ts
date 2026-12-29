"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { SeoStatus, SeoTask } from "@/lib/seo";

// Paso M.5a · Cambiar el estado de una tarea. Las que se repiten vuelven solas con su fecha nueva (lo decide la base).
// Al marcar Hecho, el aviso trae "Deshacer" por si fue sin querer: la tarea regresa a como estaba.
export function useMoveTask(say: (m: string, undo?: () => void) => void, day: (d: string) => string, after: () => void) {
  const t = useTranslations("seo");
  return useCallback(async (x: SeoTask, status: SeoStatus): Promise<SeoTask | null> => {
    const { data, error } = await createClient().from("seo_tasks").update({ status }).eq("id", x.id).select("status, due, waiting_since, done_at").maybeSingle();
    if (error || !data) { say(t("moveFail")); return null; }
    const undo = async () => {
      const { error: e } = await createClient().rpc("seo_task_undo", { p_id: x.id, p_status: x.status, p_due: x.due });
      say(t(e ? "moveFail" : "undone")); after();
    };
    if (status === "done") say(data.status === "done" ? t("doneOk") : t("againOn", { day: day(data.due) }), undo);
    return { ...x, ...(data as Pick<SeoTask, "status" | "due" | "waiting_since" | "done_at">) };
  }, [say, t, day, after]);
}

"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { SeoStatus, SeoTask } from "@/lib/seo";

// Paso M.5a · Cambiar el estado de una tarea. Las que se repiten vuelven solas con su fecha nueva (lo decide la base).
export function useMoveTask(say: (m: string) => void, day: (d: string) => string) {
  const t = useTranslations("seo");
  return useCallback(async (x: SeoTask, status: SeoStatus): Promise<SeoTask | null> => {
    const { data, error } = await createClient().from("seo_tasks").update({ status }).eq("id", x.id).select("status, due, waiting_since, done_at").maybeSingle();
    if (error || !data) { say(t("moveFail")); return null; }
    if (status === "done") say(data.status === "done" ? t("doneOk") : t("againOn", { day: day(data.due) }));
    return { ...x, ...(data as Pick<SeoTask, "status" | "due" | "waiting_since" | "done_at">) };
  }, [say, t, day]);
}

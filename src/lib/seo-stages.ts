import type { PortalView } from "@/lib/seo-portal";
import { shiftDay, stageStart } from "@/lib/seo";
import type { Tx } from "@/components/seo/portal/text";

// Paso M.5b2 · Las 3 etapas del plan con sus pasos: las usan la pantalla del cliente y su PDF
export const stagesOf = (v: PortalView, L: Tx) => [0, 1, 2].map((i) => {
  const from = stageStart(v.plan, i), to = shiftDay(stageStart(v.plan, i + 1), -1), steps = v.plan.steps.filter((x) => x.stage === i);
  return { i, from, to, steps, name: v.plan.names?.[i] || L.stages[i], done: steps.filter((x) => x.st === "done").length, now: v.today >= from && v.today <= to };
});

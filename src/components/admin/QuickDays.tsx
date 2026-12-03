"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

// Paso 6.27 · Botón rápido "+14 días" sin abrir la ficha
export default function QuickDays({ id, days = 14 }: { id: string; days?: number }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  async function go(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    setState("busy");
    const r = await fetch("/api/admin/company", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "days", days }) }).catch(() => null);
    setState(r?.ok ? "done" : "idle");
    if (r?.ok) router.refresh();
  }
  return (
    <button type="button" onClick={go} disabled={state === "busy"}
      className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition-colors ${state === "done" ? "border-[#c7e6de] bg-[#e2f3ef] text-[#0f766e]" : "border-[#dfe4e9] bg-white text-[#0b1f3a] hover:border-[#0f766e]"}`}>
      {state === "done" ? "✓ " : "+"}{t("x.nDaysShort", { n: days })}
    </button>
  );
}

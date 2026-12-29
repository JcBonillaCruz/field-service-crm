"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import type { TreeCal } from "@/lib/tree-jobs";

// Paso M.4b · Tira de la Agenda (día, mes y despacho): las visitas para cotizar árboles de los días que se están viendo
export default function TreeStrip({ rows }: { rows: TreeCal[] }) {
  const t = useTranslations("treeJob"), tag = intlTag(useLocale());
  if (!rows.length) return null;
  return (
    <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 [scrollbar-width:thin] lg:px-5">
      <span className="shrink-0 text-[12.5px] font-semibold text-slate-700">{t("strip")}</span>
      {rows.map((v) => (
        <Link key={v.id} prefetch={false} href={`/dashboard/jobs/trees/${v.id}`} className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#86c79a] bg-[#eef8ef] px-2.5 text-[12.5px] font-semibold text-[#15803d] hover:opacity-80 ${v.todo ? "" : "opacity-70"}`}>
          {new Date(v.visit_at).toLocaleString(tag, { weekday: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · <span className="max-w-[160px] truncate text-[#0b1f3a]">{v.customer_name}</span>
        </Link>
      ))}
    </div>
  );
}

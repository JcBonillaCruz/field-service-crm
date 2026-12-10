"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { JOB_STATUS_TONE, LinkedJob } from "@/lib/construction-jobs";
import { OutlineTag } from "@/components/AppIcons";
import { Icon } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.10 · Lista de visitas (trabajos) ligadas a una etapa o a una orden del taller.
//   Cada renglón lleva al trabajo: número, fecha y hora, quién va y su estado.
// =====================================================================
export const CAL_ICON = "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4";

export function visitWhen(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function LinkedVisits({ jobs, empty, showKind = false }: { jobs: LinkedJob[]; empty?: string; showKind?: boolean }) {
  const t = useTranslations("cjobs");
  if (!jobs.length) return empty ? <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{empty}</p> : null;
  return (
    <div className="flex flex-col">
      {jobs.map((j) => (
        <Link prefetch={false} key={j.id} href={`/dashboard/jobs/${j.id}`}
          className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] transition-colors hover:bg-[#f3fbf8]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#f1f5f9] text-[#64748b]"><Icon d={CAL_ICON} /></span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[#0b1f3a]">{showKind && j.cabinet_visit ? `${t(`kind.${j.cabinet_visit}`)} · ` : ""}#{j.number}{j.title ? ` · ${j.title}` : ""}</b>
            <span className="block truncate text-[11.5px] text-[#5b6b80]">{[j.starts_at ? visitWhen(j.starts_at) : t("unscheduled"), j.techs.length ? j.techs.join(", ") : t("noTech")].join(" · ")}</span>
          </span>
          <OutlineTag tone={JOB_STATUS_TONE[j.status] ?? "gray"}>{t(`js.${j.status}`)}</OutlineTag>
        </Link>
      ))}
    </div>
  );
}

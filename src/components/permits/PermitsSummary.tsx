"use client";

import Link from "next/link";
import { useCompanyModule } from "@/components/module-ctx";
import { TONES, hasPermits, isOpen, permitHref, toneOf } from "@/lib/permits";
import { PermitArt, usePermitText } from "@/components/permits/PermitBits";
import { permitName, usePermitList } from "@/components/permits/PermitsPage";
import { addDays, isoDay } from "@/lib/jobs";

// Paso M.0b · En los tableros (Inicio, Trabajos y Construcción): rojo, anaranjado y verde, y lo primero que hay que hacer
export default function PermitsSummary({ companyId, className = "" }: { companyId: string; className?: string }) {
  const mod = useCompanyModule(), on = hasPermits(mod);
  const x = usePermitText(), t = x.t;
  const { list } = usePermitList(companyId, on);
  if (!on || !list?.length) return null;
  const month = isoDay(addDays(new Date(), -30));
  const open = list.filter(isOpen), n = { red: open.filter((p) => toneOf(p) === "red").length, orange: open.filter((p) => toneOf(p) === "orange").length, green: list.filter((p) => p.status === "passed" && (p.result_at ?? "").slice(0, 10) >= month).length };
  if (!open.length && !n.green) return null;
  return (
    <section aria-label={t("pageTitle")} className={`rounded-2xl border border-slate-200 bg-white ${className}`}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5 lg:px-5">
        <Link prefetch={false} href="/dashboard/jobs/permits" className="flex items-center gap-3"><PermitArt size={40} /><span><span className="block text-[17px] font-semibold leading-tight text-[#0b1f3a]">{t("pageTitle")}</span><span className="block text-[12.5px] text-slate-600">{open.length ? t("sumOpen", { n: open.length }) : t("sumNone")}</span></span></Link>
        <span className="ml-auto flex flex-wrap gap-2">
          {(["red", "orange", "green"] as const).map((k) => <Link key={k} prefetch={false} href={`/dashboard/jobs/permits?c=${k}`} className="flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] font-semibold transition-opacity hover:opacity-80" style={{ background: TONES[k].bg, color: TONES[k].fg }}><b className="text-[17px]">{n[k]}</b>{t(k === "green" ? "sumGreen" : `tile.${k}`)}</Link>)}
        </span>
      </div>
      {open.length > 0 && (
        <ul className="grid border-t border-slate-200 md:grid-cols-2 xl:grid-cols-4">
          {open.slice(0, 4).map((p) => (
            <li key={p.id} className="min-w-0"><Link prefetch={false} href={permitHref(p)} className="flex h-full items-center gap-2.5 px-4 py-3 hover:bg-slate-50 lg:px-5"><span className="h-10 w-1 shrink-0 rounded-full" style={{ background: TONES[toneOf(p)].line }} />
              <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{permitName(p)}</span><span className="block text-[12.5px] font-semibold leading-snug" style={{ color: TONES[toneOf(p)].fg }}>{x.need(p)}</span></span></Link></li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Tira de la Agenda: las inspecciones de los días que se están viendo
export function PermitStrip({ companyId, from, to }: { companyId: string; from: string; to: string }) {
  const mod = useCompanyModule(), on = hasPermits(mod);
  const x = usePermitText();
  const { list } = usePermitList(companyId, on);
  const rows = (list ?? []).filter((p) => p.inspect_on && p.inspect_on >= from && p.inspect_on <= to).sort((a, b) => `${a.inspect_on}${a.inspect_from ?? ""}`.localeCompare(`${b.inspect_on}${b.inspect_from ?? ""}`));
  if (!on || !rows.length) return null;
  return (
    <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 [scrollbar-width:thin] lg:px-5">
      <span className="shrink-0 text-[12.5px] font-semibold text-slate-700">{x.t("strip")}</span>
      {rows.map((p) => (
        <Link key={p.id} prefetch={false} href={permitHref(p)} title={x.need(p)} className="flex h-8 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-[12.5px] font-semibold hover:opacity-80" style={{ borderColor: TONES[toneOf(p)].line, background: TONES[toneOf(p)].bg, color: TONES[toneOf(p)].fg }}>
          {x.day(p.inspect_on)}{x.hours(p) ? ` · ${x.hours(p)}` : ""} · <span className="max-w-[160px] truncate text-[#0b1f3a]">{permitName(p)}</span>
        </Link>
      ))}
    </div>
  );
}

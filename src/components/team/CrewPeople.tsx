"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useTeamBase } from "@/components/team/useTeamBase";

// =====================================================================
// Paso 7.6c · Equipo: la gente de cuadrilla que NO usa la app también está aquí, con su pago.
// Se agregan en Trabajos → Cuadrillas; aquí el dueño o el manager ponen cómo se les paga
// (por hora, % o por trabajo) y, si es por trabajo, cuánto por cada tipo de trabajo (siempre van en cuadrilla).
// =====================================================================
export type CrewPerson = {
  id: string; name: string; phone: string | null; crew: string; color: string;
  worker_type: "employee" | "subcontractor"; pay_type: "hourly" | "per_job" | "percent" | null; pay_rate: number | null;
  type_rates: Record<string, number>;
};

export default function CrewPeople({ people, canPay }: { people: CrewPerson[]; canPay: boolean }) {
  const t = useTranslations("crewPeople");
  const base = useTeamBase();
  if (!people.length) return null;
  const money = (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v);
  const payText = (p: CrewPerson) => !p.pay_type || p.pay_rate == null ? t("noPay")
    : p.pay_type === "hourly" ? t("perHour", { amt: money(p.pay_rate) }) : p.pay_type === "percent" ? t("pct", { n: p.pay_rate })
      : `${t("perJob", { amt: money(p.pay_rate) })}${Object.keys(p.type_rates).length ? ` · ${t("nTypes", { n: Object.keys(p.type_rates).length })}` : ""}`;

  return (
    <section className="mx-3 mb-6 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:mx-6">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 px-4 py-3 lg:px-5">
        <div>
          <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("title")} <span className="font-normal text-slate-400">· {people.length}</span></p>
          <p className="text-[12.5px] text-slate-500">{t("hint")}</p>
        </div>
        <Link prefetch={false} href="/dashboard/jobs/crews" className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("manage")}</Link>
      </div>
      <ul className="divide-y divide-slate-100">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 lg:px-5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-600">
              {p.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{p.name}</span>
              <span className="flex items-center gap-1.5 truncate text-[12px] text-slate-400">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />{t("crewOf", { crew: p.crew })} · {t(`wt.${p.worker_type}`)}{p.phone ? ` · ${p.phone}` : ""}
              </span>
            </span>
            {canPay && <span className={`text-[13px] font-medium ${p.pay_type ? "text-slate-600" : "text-[#b45309]"}`}>{payText(p)}</span>}
            {canPay && <Link prefetch={false} href={`/dashboard/team/crew/${p.id}?tab=pay&back=${encodeURIComponent(base)}`} className="inline-flex h-11 items-center whitespace-nowrap rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-[#0f766e] hover:border-[#14a39a] lg:h-9">{t("editPay")}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}

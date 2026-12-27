"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";

// =====================================================================
// Paso M.1 · "Ya vienen": las visitas de planes recurrentes de los próximos 14 días, con el aviso al cliente
// (✓ Cliente avisado · Se avisa el lun 14 · sin aviso automático). Cada tarjeta abre su trabajo.
// =====================================================================
export type ComingVisit = {
  id: string; job_id: string; starts_at: string; reminder_sent_at: string | null; customer_reply: string | null;
  customer_name: string; type_name: string | null; type_color: string | null; price: number | null;
};

const DAY = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export default function ComingSoon({ visits, reminderDays }: { visits: ComingVisit[]; reminderDays: number | null }) {
  const t = useTranslations("comingSoon");
  const { usd } = useJobsTx();
  const locale = t("locale");
  if (!visits.length) return null;
  const today = startOfDay(new Date());
  const inDays = (iso: string) => Math.round((startOfDay(new Date(iso)) - today) / DAY);
  const when = (n: number) => (n <= 0 ? t("today") : n === 1 ? t("tomorrow") : t("inDays", { n }));
  const notice = (v: ComingVisit) => {
    if (v.customer_reply === "confirmed") return { ok: true, text: t("confirmed") };
    if (v.reminder_sent_at) return { ok: true, text: t("told") };
    if (reminderDays === null) return { ok: false, text: t("noAuto") };
    const d = new Date(new Date(v.starts_at).getTime() - reminderDays * DAY);
    return { ok: false, text: t("willTell", { day: d.toLocaleDateString(locale, { weekday: "short", day: "numeric" }) }) };
  };
  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-baseline gap-2">
        <h2 className="text-[15.5px] font-semibold text-[#0b1f3a]">{t("title")}</h2>
        <span className="text-[12.5px] text-slate-400">{t("sub", { n: visits.length })}</span>
      </div>
      <div className="mt-3 flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {visits.map((v) => {
          const n = inDays(v.starts_at), nt = notice(v);
          return (
            <Link key={v.id} prefetch={false} href={`/dashboard/jobs/${v.job_id}`}
              className="group w-[11.5rem] shrink-0 rounded-xl border border-slate-200 bg-white p-3 transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_8px_20px_rgba(15,40,60,0.08)]">
              <p className={`text-[12px] font-semibold ${n <= 1 ? "text-[#c2410c]" : "text-slate-400"}`}>{when(n)}</p>
              <p className="mt-0.5 truncate text-[14px] font-semibold text-[#0b1f3a]">{v.customer_name}</p>
              <p className="truncate text-[12.5px] text-slate-500">
                {v.type_name && <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: v.type_color ?? "#94a3b8" }} />}
                {v.type_name ?? ""}{v.price ? ` · ${usd(v.price)}` : ""}
              </p>
              <p className={`mt-2 text-[12px] font-medium ${nt.ok ? "text-[#15803d]" : "text-slate-400"}`}>{nt.ok ? "✓ " : ""}{nt.text}</p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

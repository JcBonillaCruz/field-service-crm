import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { intlTag } from "@/i18n/config";
import PrintBar from "@/components/sales/PrintBar";
import { dayKeyIn, isIsoDay, safeTz } from "@/lib/finance-period";
import { getJobSettings, getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { moduleOf } from "@/lib/admin-data";
import { isBaseTask, poolSettings, tasksOf } from "@/lib/pools";
import { RoutesData, Stop, dueTasks, leadOf, stopAddress } from "@/lib/pool-routes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Print | BrightPro" };

// Paso M.3c · La hoja de la ruta en papel: una hoja por técnico, con espacio para apuntar las lecturas
export default async function Page({ searchParams }: { searchParams: { day?: string; tech?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role) || moduleOf(current.industry) !== "pool") notFound();
  const t = await getTranslations("pools"), tag = intlTag(await getLocale());
  const tz = safeTz((await getJobSettings(current.id)).data?.timezone as string | undefined);
  const day = isIsoDay(searchParams.day) ? searchParams.day : dayKeyIn(tz)(new Date());
  const { data, error } = await supabase.rpc("pool_routes_page", { p_company: current.id, p_day: day, p_from: day, p_to: day });
  if (error) throw new Error(error.message);
  const d = data as RoutesData, st = poolSettings(d.settings), at = new Date(`${day}T12:00:00Z`);
  const by = new Map<string, Stop[]>();
  for (const s of d.stops) { const k = leadOf(s); if (!searchParams.tech || searchParams.tech === k) by.set(k, [...(by.get(k) ?? []), s]); }
  const date = at.toLocaleDateString(tag, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const name = (k: { id: string; label: string | null }) => k.label || (isBaseTask(k.id) ? t(`task.${k.id}` as never) : "");
  const line = "inline-block w-14 border-b border-slate-500";
  return (
    <div className="min-h-screen bg-[#eef1f4] print:bg-white">
      <PrintBar auto title={`${t("tabRoutes")} · ${date}`} />
      <div className="mx-auto max-w-[850px] px-2 py-6 print:max-w-none print:p-0">
        {!by.size && <p className="rounded-xl bg-white p-6 text-[15px] text-slate-700">{t("rtEmpty")}</p>}
        {Array.from(by).map(([k, list]) => (
          <section key={k} className="mb-6 break-after-page bg-white p-7 text-[#0b1f3a] shadow-sm last:break-after-auto print:mb-0 print:p-0 print:shadow-none">
            <header className="flex items-end justify-between gap-4 border-b-2 border-[#0b1f3a] pb-2"><div><h1 className="text-[20px] font-bold">{k === "none" ? t("noTech") : list[0].techs[0].name}</h1><p className="text-[13px] first-letter:uppercase">{date}</p></div>
              <p className="text-right text-[13px]">{current.name}<br />{t("nStops", { n: list.length })}</p></header>
            <ol>{list.map((s, i) => (
              <li key={s.visit_id} className="flex break-inside-avoid gap-3 border-b border-slate-300 py-3">
                <b className="w-6 shrink-0 text-[17px]">{i + 1}</b>
                <div className="min-w-0 flex-1 text-[13px]">
                  <div className="flex justify-between gap-3"><b className="text-[15px]">{s.customer}</b><span className="shrink-0 font-semibold">{new Date(s.starts_at).toLocaleTimeString(tag, { timeZone: tz, hour: "numeric", minute: "2-digit" })}</span></div>
                  <p>{[stopAddress(s.site, true), s.phone].filter(Boolean).join(" · ")}</p>
                  {s.pools.map((p) => { const due = dueTasks(p, st, new Date(s.starts_at)); return (
                    <div key={p.id} className="mt-1.5">
                      <p>{[p.name, t("rowSub", { gal: p.gallons.toLocaleString(tag), water: t(`water.${p.water}`).toLowerCase() })].filter(Boolean).join(" · ")}</p>
                      {(p.gate_code || p.gate_note || p.dog) && <p><b>{t("photo.gate")}:</b> {[p.gate_code, p.gate_note].filter(Boolean).join(" · ") || "—"}{p.dog ? <> · <b>{t("dog")}:</b> {p.dog}</> : null}</p>}
                      {p.note && <p><b>{t("note")}:</b> {p.note}</p>}
                      {due.length > 0 && <p className="font-semibold">{t("dueToday")} {due.map(name).join(", ")}</p>}
                      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{(["fc", "ph", "ta"] as const).map((r) => <span key={r}>{t(`rd.${r}`)} <span className={line} /></span>)}{tasksOf(st, p.water).filter((x) => !x.months).map((x) => <span key={x.id} className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 border border-slate-600" />{name(x)}</span>)}</p>
                    </div>); })}
                </div>
              </li>))}</ol>
          </section>
        ))}
      </div>
    </div>
  );
}

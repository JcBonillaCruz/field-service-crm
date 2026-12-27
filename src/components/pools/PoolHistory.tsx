"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { ReadingKey, balanceOf, fcMinimum, readingState } from "@/lib/pool-chem";
import { Pool, PoolSettings, isBaseTask, isDue, nextDue, poolRanges, tasksOf } from "@/lib/pools";
import { pCard, pH2 } from "@/components/pools/PoolBits";
import { useDoseText } from "@/components/pools/PoolReadings";

// Paso M.3b · En la ficha: última lectura, cómo ha ido el pH y el cloro, las últimas visitas y lo que se repite solo
function Line({ label, vals, lo, hi, dates }: { label: string; vals: number[]; lo: number; hi: number; dates: string[] }) {
  const t = useTranslations("pools"), W = 260, H = 104, mn = Math.min(lo, ...vals), mx = Math.max(hi, ...vals), pad = (mx - mn) * 0.12 || 1;
  const X = (i: number) => 12 + (i * (W - 52)) / Math.max(1, vals.length - 1), Y = (v: number) => 8 + ((mx + pad - v) / (mx - mn + 2 * pad)) * (H - 30), bad = (v: number) => v < lo - 1e-6 || v > hi + 1e-6, last = vals[vals.length - 1];
  return (
    <figure className="min-w-0"><figcaption className="text-[13px] text-slate-600"><b className="font-semibold text-[#0b1f3a]">{label}</b> {t("rangeN", { a: lo, b: hi })}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${vals.join(", ")}`} className="w-full"><rect x="0" y={Y(hi)} width={W - 34} height={Math.max(2, Y(lo) - Y(hi))} rx="5" fill="#e6f5f0" />
        <polyline points={vals.map((v, i) => `${X(i)},${Y(v)}`).join(" ")} fill="none" stroke="#0b1f3a" strokeWidth="2" strokeLinejoin="round" />{vals.map((v, i) => <circle key={i} cx={X(i)} cy={Y(v)} r="4" fill={bad(v) ? "#d3183f" : "#0b1f3a"} />)}
        <text x={X(vals.length - 1) + 9} y={Y(last) + 4} fontSize="13" fontWeight="700" fill={bad(last) ? "#be123c" : "#0b1f3a"}>{last}</text><text x="2" y={H - 3} fontSize="11.5" fill="#475569">{dates[0]}</text><text x={X(vals.length - 1)} y={H - 3} fontSize="11.5" fill="#475569" textAnchor="middle">{dates[dates.length - 1]}</text></svg></figure>
  );
}

export function LastReading({ pool: p, settings }: { pool: Pool; settings: PoolSettings }) {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  const doses = useDoseText();
  const visits = p.visits ?? [], last = visits[0], r = poolRanges(settings);
  if (!last) return <section className={pCard}><h2 className={pH2}>{t("lastReading")}</h2><p className="mt-1.5 text-[14px] text-slate-600">{t("noReadings")}</p></section>;
  const day = (s: string) => new Date(s).toLocaleDateString(tag, { day: "numeric", month: "short" });
  // CYA, calcio y sal: la última vez que se midieron, con su fecha si no fue en esta visita
  const get = (k: ReadingKey) => { const v = visits.find((x) => x.readings[k] != null); return v ? { v: v.readings[k]!, old: v.id !== last.id ? day(v.done_at) : "" } : null; };
  const cya = get("cya")?.v ?? 40, keys: ReadingKey[] = ["fc", "ph", "ta", "cya", "ch", ...(p.water === "salt" ? ["salt" as const] : [])];
  const lsiBad = last.lsi_before != null && balanceOf(last.lsi_before, r.lsi) !== "ok";
  const chart = [...visits].reverse(), dates = chart.map((x) => day(x.done_at));
  const tile = (label: string, value: string, sub: string, bad: boolean) => <div key={label} className={`min-w-0 rounded-xl border px-3 py-2.5 ${bad ? "border-[#d3183f]" : "border-slate-200"}`}><p className="truncate text-[13px] text-slate-600">{label}</p><b className={`text-[19px] font-bold ${bad ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{value}</b><p className={`text-[12.5px] ${bad ? "font-semibold text-[#be123c]" : "text-slate-600"}`}>{sub}</p></div>;
  return (
    <section className={pCard}>
      <h2 className={pH2}>{t("lastReading")}</h2><p className="mb-3 text-[13px] text-slate-600">{new Date(last.done_at).toLocaleString(tag, { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {last.by_name}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6">{keys.map((k) => { const g = get(k); if (!g) return null; const st = readingState(k, g.v, { cya, kind: p.water }, r), [a, b] = k === "fc" ? [fcMinimum(cya, p.water), r.fcMax] : k === "tempF" ? [0, 0] : [r[k].min, r[k].max];
        return tile(k === "cya" ? "CYA" : t(`rd.${k}`), g.v.toLocaleString(tag), g.old ? t("measuredOn", { date: g.old }) : t("rangeN", { a: a.toLocaleString(tag), b: b.toLocaleString(tag) }), st !== 0); })}
        {last.lsi_before != null && tile(t("balance"), `${last.lsi_before > 0 ? "+" : ""}${last.lsi_before.toLocaleString(tag)}`, t("rangeN", { a: `−${r.lsi}`, b: `+${r.lsi}` }), lsiBad)}</div>
      {chart.length > 1 && <div className="mt-4 grid gap-4 sm:grid-cols-2"><Line label="pH" vals={chart.map((x) => x.readings.ph!)} lo={r.ph.min} hi={r.ph.max} dates={dates} /><Line label={t("rd.fc")} vals={chart.map((x) => x.readings.fc!)} lo={fcMinimum(cya, p.water)} hi={r.fcMax} dates={dates} /></div>}
      <h3 className="mt-4 text-[14px] font-semibold text-[#0b1f3a]">{t("lastVisits")}</h3>
      <ul className="divide-y divide-slate-100">{visits.slice(0, 5).map((x) => <li key={x.id}><Link prefetch={false} href={`/dashboard/jobs/${x.job_id}`} className="-mx-2 block rounded-lg px-2 py-2.5 text-[14px] hover:bg-slate-50"><span className="flex justify-between gap-3"><b className="font-semibold text-[#0b1f3a]">{day(x.done_at)} · {t("rd.fc")} {x.readings.fc?.toLocaleString(tag)} · pH {x.readings.ph?.toLocaleString(tag)}</b><span className="shrink-0 text-[13px] text-slate-600">{x.by_name}</span></span><span className="block text-[13px] text-slate-600">{doses(x.doses) || t("nothing")}</span>{x.note && <span className="block text-[13px] text-[#0b1f3a]">{x.note}</span>}</Link></li>)}</ul>
    </section>
  );
}

export function Repeats({ pool: p, settings }: { pool: Pool; settings: PoolSettings }) {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  const list = tasksOf(settings, p.water).filter((k) => k.months > 0), at = (k: string) => p.tasks_last?.[k];
  if (!list.length) return null;
  return (
    <section className={pCard}><h2 className={pH2}>{t("repeats")}</h2>
      {list.map((k, i) => { const due = isDue(at(k.id), k.months), n = nextDue(at(k.id), k.months); return (
        <div key={k.id} className={`py-2.5 ${i ? "border-t border-slate-100" : ""}`}><div><b className="block text-[14.5px] font-semibold text-[#0b1f3a]">{k.label || (isBaseTask(k.id) ? t(`task.${k.id}` as never) : "")}</b><span className="text-[13px] text-slate-600">{t("everyMonths", { n: k.months })}{n && !due ? ` · ${t("nextOn", { date: n.toLocaleDateString(tag, { day: "numeric", month: "short" }) })}` : ""}</span></div>
          {due && <span className="block text-[13px] font-semibold text-[#a34a10]">{t("dueNext")}</span>}</div>); })}
    </section>
  );
}

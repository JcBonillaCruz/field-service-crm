"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import { ReadingKey, balanceOf, readingState } from "@/lib/pool-chem";
import { DoneDose, PoolSettings, PoolVisitRow, Water, poolRanges } from "@/lib/pools";
import { DropArt, Pick, PoolTabs, pBtn, pCard } from "@/components/pools/PoolBits";

// Paso M.3b · Lecturas de todas las albercas, por día. Vienen 60 y se piden más con el botón.
export type ReadingRow = Omit<PoolVisitRow, "tasks" | "note" | "photo"> & { pool_id: string; name: string | null; water: Water; gallons: number; customer: string };
export const READ_COLS: ReadingKey[] = ["fc", "ph", "ta", "cya", "ch"];
export function useDoseText() {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  return (l: DoneDose[]) => l.map((d) => `${d.amount.toLocaleString(tag)} ${t(`unit.${d.unit}`)} ${d.name}`).join(", ");
}

export default function PoolReadings({ companyId, settings, rows: first }: { companyId: string; settings: PoolSettings; rows: ReadingRow[] }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const tag = intlTag(useLocale());
  const router = useRouter();
  const doses = useDoseText();
  const [older, setOlder] = useState<ReadingRow[]>([]);
  const [end, setEnd] = useState(first.length < 60);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [show, setShow] = useState<"all" | "bad">("all");
  useLive(["pool_visits"], () => router.refresh());
  const ranges = useMemo(() => poolRanges(settings), [settings]);
  const rows = useMemo(() => [...first, ...older.filter((o) => !first.some((f) => f.id === o.id))], [first, older]);
  const stateOf = (r: ReadingRow, k: ReadingKey) => (r.readings[k] == null ? 0 : readingState(k, r.readings[k]!, { cya: r.readings.cya ?? 40, kind: r.water }, ranges));
  const isBad = (r: ReadingRow) => READ_COLS.some((k) => stateOf(r, k)) || (r.lsi_before != null && balanceOf(r.lsi_before, ranges.lsi) !== "ok");
  const shown = show === "bad" ? rows.filter(isBad) : rows;
  const days = useMemo(() => { const m = new Map<string, ReadingRow[]>(); for (const r of shown) { const k = new Date(r.done_at).toLocaleDateString(tag, { weekday: "long", day: "numeric", month: "long" }); m.set(k, [...(m.get(k) ?? []), r]); } return Array.from(m.entries()); }, [shown, tag]);
  async function more() {
    setBusy(true); setErr(false);
    const { data, error } = await createClient().rpc("pool_readings_page", { p_company: companyId, p_before: rows[rows.length - 1].done_at });
    setBusy(false);
    if (error) return setErr(true);
    const l = (data as { rows: ReadingRow[] }).rows;
    setOlder((o) => [...o, ...l]); setEnd(l.length < 60);
  }
  const num = (r: ReadingRow, k: ReadingKey) => <span className={stateOf(r, k) ? "font-bold text-[#be123c]" : ""}>{r.readings[k]?.toLocaleString(tag) ?? "—"}</span>;
  const time = (r: ReadingRow) => new Date(r.done_at).toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" });
  return (
    <>
      <PoolTabs active="readings" />
      <div className="px-4 py-5 sm:px-7">
        <h1 className="text-[20px] font-bold text-[#0b1f3a]">{t("tabReadings")}</h1><p className="mb-3 text-[14px] text-slate-600">{t("readSub")}</p>
        {!rows.length ? <div className={`${pCard} flex flex-col items-center px-6 py-14 text-center`}><DropArt size={64} /><h2 className="mt-3 text-[17px] font-bold text-[#0b1f3a]">{t("readEmpty")}</h2><p className="mt-1 max-w-md text-[14.5px] text-slate-600">{t("readEmptyText")}</p></div> : <>
          <div className="mb-2"><Pick label={t("tabReadings")} value={show} onChange={setShow} options={[{ value: "all", label: t("readAll") }, { value: "bad", label: t("readBad", { n: rows.filter(isBad).length }) }]} /></div>
          {!days.length && <div className={`${pCard} text-[14.5px] text-slate-700`}>{t("readNoBad")}</div>}
          {days.map(([day, l]) => (
            <section key={day} className="mb-4"><h2 className="mb-1.5 text-[14px] font-semibold text-slate-700 first-letter:uppercase">{day}</h2>
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <table className="hidden w-full table-fixed text-left text-[14px] lg:table"><thead><tr className="border-b border-slate-200 text-[13px] text-slate-600"><th className="w-[21%] px-4 py-2.5 font-semibold">{t("tabPool")}</th>{READ_COLS.map((k) => <th key={k} className="w-[9%] px-2 py-2.5 text-right font-semibold">{k === "cya" ? "CYA" : k === "fc" ? t("f.chlorine.reading") : t(`rd.${k}`)}</th>)}<th className="px-4 py-2.5 font-semibold">{t("added")}</th><th className="w-[14%] px-4 py-2.5 font-semibold">{t("who")}</th></tr></thead>
                  <tbody>{l.map((r) => <tr key={r.id} className="border-b border-slate-100 last:border-0"><td className="px-4 py-3"><Link prefetch={false} href={`/dashboard/jobs/pools/${r.pool_id}`} className="font-semibold text-[#0b1f3a] hover:underline">{r.customer}{r.name ? ` · ${r.name}` : ""}</Link></td>{READ_COLS.map((k) => <td key={k} className="px-2 py-3 text-right">{num(r, k)}</td>)}<td className="px-4 py-3 text-slate-700">{doses(r.doses) || t("nothing")}</td><td className="px-4 py-3 text-slate-700">{r.by_name}<span className="block text-[13px] text-slate-600">{time(r)}</span></td></tr>)}</tbody></table>
                <ul className="divide-y divide-slate-100 lg:hidden">{l.map((r) => <li key={r.id}><Link prefetch={false} href={`/dashboard/jobs/pools/${r.pool_id}`} className="block px-4 py-3 active:bg-slate-50"><span className="flex justify-between gap-3"><b className="truncate text-[15px] font-semibold text-[#0b1f3a]">{r.customer}{r.name ? ` · ${r.name}` : ""}</b><span className="shrink-0 text-[13px] text-slate-600">{time(r)}</span></span>
                  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[14px] text-[#0b1f3a]">{READ_COLS.filter((k) => r.readings[k] != null).map((k) => <span key={k}>{t(`rd.${k}`)} {num(r, k)}</span>)}</span><span className="mt-1 block text-[13px] text-slate-600">{doses(r.doses) || t("nothing")} · {r.by_name}</span></Link></li>)}</ul>
              </div></section>
          ))}
          {err && <p role="alert" className="mb-2 text-[14px] font-semibold text-[#be123c]">{t("vLoadFail")}</p>}
          {!end && <button type="button" onClick={more} disabled={busy} className={pBtn}>{busy ? tc("loading") : t("readMore")}</button>}
        </>}
      </div>
    </>
  );
}

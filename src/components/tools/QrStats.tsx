"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { exportQrCodes } from "@/lib/qr-backup";
import { useLocale, useTranslations } from "next-intl";
import { QrDownload, QrRecord, qrSummary } from "@/lib/qr-codes";
import { KIND_TONE, KindArt, QrBadgeArt } from "@/components/tools/QrArt";
import QrThumb from "@/components/tools/QrThumb";
import { ago } from "@/components/tools/QrList";
import type { ScanPlace } from "@/components/tools/QrScanMap";

const QrScanMap = dynamic(() => import("@/components/tools/QrScanMap"), { ssr: false, loading: () => <div className="h-full w-full animate-pulse bg-slate-100" /> });

// =====================================================================
// Paso QR.1 · Historial de escaneos (de un código o de todos):
// cuántas veces, cuándo, desde dónde (ciudad aproximada por la red del teléfono) y con qué teléfono.
// =====================================================================
export type ScanRow = { id: number; qr_id: string; scanned_at: string; city: string | null; region: string | null; country: string | null; lat: number | null; lng: number | null; device: string | null; os: string | null; browser: string | null; ip_hash: string | null };
type Period = 7 | 30 | 90 | 0;

export default function QrStats({ codes, scans, single = false, companyLogo }: { codes: QrRecord[]; scans: ScanRow[]; single?: boolean; companyLogo: string | null }) {
  const t = useTranslations("qr");
  const locale = useLocale();
  const [period, setPeriod] = useState<Period>(30);
  const [origin] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""));
  const rec = single ? codes[0] : null;
  const router = useRouter();
  const [restoring, setRestoring] = useState<string | null>(null);
  // Paso QR.5: regresar a una versión descargada (vuelve a poner esa información y abre el editor)
  async function restore(v: QrDownload) {
    if (!rec) return; setRestoring(v.at);
    await createClient().from("qr_codes").update({ kind: v.kind, dynamic: v.dynamic, content: v.content, name: v.name || rec.name }).eq("id", rec.id);
    router.push(`/dashboard/tools/qr/${rec.id}/edit`);
  }
  const versions = (rec?.downloads ?? []) as QrDownload[];
  const versionsBlock = rec ? (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="mb-1 text-[14px] font-semibold text-[#0b1f3a]">{t("versions")}</h3>
      <p className="mb-3 text-[12.5px] text-slate-500">{t("versionsHint")}</p>
      {versions.length === 0 ? <p className="py-3 text-center text-[13px] text-slate-400">{t("noVersions")}</p> : (
        <div className="divide-y divide-slate-100">
          {versions.map((v, i) => (
            <div key={v.at} className="flex flex-wrap items-center gap-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: KIND_TONE[v.kind]?.bg }}><KindArt kind={v.kind} className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-[#0b1f3a]">{t(`kind.${v.kind}`)} · {v.summary || "—"}{i === 0 && <span className="ml-2 rounded-[10px] border border-[#14a39a] px-1.5 text-[10.5px] font-semibold text-[#0f766e]">{t("latest")}</span>}</p>
                <p className="text-[12px] text-slate-500">{new Date(v.at).toLocaleString("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(",", " ·")} · {v.format} · {v.size} px · {v.dynamic ? t("dynamicTag") : t("modeDirectShort")}</p>
              </div>
              {i > 0 && <button type="button" disabled={restoring === v.at} onClick={() => restore(v)} className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] font-semibold text-slate-700 hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-60">{t("useVersion")}</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  ) : null;
  const byId = useMemo(() => new Map(codes.map((c) => [c.id, c])), [codes]);
  const list = useMemo(() => (period ? scans.filter((s) => Date.now() - new Date(s.scanned_at).getTime() < period * 86400000) : scans), [scans, period]);
  const unique = new Set(list.map((s) => s.ip_hash).filter(Boolean)).size;
  const today = scans.filter((s) => new Date(s.scanned_at).toDateString() === new Date().toDateString()).length;
  const place = (s: ScanRow) => [s.city, s.region, s.country].filter(Boolean).join(", ") || t("unknownPlace");

  // Escaneos por día (barras)
  const days = period || 90;
  const series = useMemo(() => {
    const out: { d: Date; n: number }[] = [];
    const start = new Date(); start.setHours(0, 0, 0, 0);
    for (let i = days - 1; i >= 0; i--) out.push({ d: new Date(start.getTime() - i * 86400000), n: 0 });
    const idx = new Map(out.map((x, i) => [x.d.toDateString(), i]));
    list.forEach((s) => { const i = idx.get(new Date(s.scanned_at).toDateString()); if (i !== undefined) out[i].n++; });
    return out;
  }, [list, days]);
  const maxN = Math.max(1, ...series.map((x) => x.n));

  const places = useMemo(() => {
    const m = new Map<string, ScanPlace & { key: string }>();
    list.forEach((s) => {
      const key = place(s);
      const p = m.get(key) ?? { key, label: key, count: 0, lat: s.lat ?? NaN, lng: s.lng ?? NaN };
      p.count++; if (isNaN(p.lat) && s.lat != null && s.lng != null) { p.lat = s.lat; p.lng = s.lng; }
      m.set(key, p);
    });
    return Array.from(m.values()).sort((a, b) => b.count - a.count);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const mapPlaces = places.filter((p) => !isNaN(p.lat) && !isNaN(p.lng));
  const devices = useMemo(() => {
    const m = new Map<string, number>();
    list.forEach((s) => { const k = s.os === "iOS" ? "iPhone" : s.os === "Android" ? "Android" : s.device === "computer" ? t("computer") : t("other"); m.set(k, (m.get(k) ?? 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const topCodes = useMemo(() => {
    const m = new Map<string, number>();
    list.forEach((s) => m.set(s.qr_id, (m.get(s.qr_id) ?? 0) + 1));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [list]);
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

  const card = "rounded-2xl border border-slate-200 bg-white p-4";
  const h3 = "mb-3 text-[14px] font-semibold text-[#0b1f3a]";
  const bar = (label: string, n: number, max: number, href?: string) => {
    const inner = <><div className="flex items-center justify-between text-[13px]"><span className="truncate text-slate-700">{label}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{n}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-[#14a39a]" style={{ width: `${(n / Math.max(1, max)) * 100}%` }} /></div></>;
    return href ? <Link key={label + href} href={href} className="block rounded-lg px-1 py-1 hover:bg-[#f3fbf8]">{inner}</Link> : <div key={label} className="px-1 py-1">{inner}</div>;
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f4f6f8] px-4 py-5 lg:px-7">
      <Link href="/dashboard/tools/qr" className="mb-3 inline-block text-[13px] font-semibold text-slate-500 hover:text-[#0f766e]">← {t("myCodes")}</Link>
      {rec ? (
        <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex h-28 w-24 items-center justify-center rounded-xl bg-[#f7f9fb] p-1.5"><QrThumb rec={rec} companyLogo={companyLogo} className="max-h-full max-w-full" /></div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5"><span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ background: KIND_TONE[rec.kind]?.bg }}><KindArt kind={rec.kind} className="h-4 w-4" /></span>
              <span className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{t(`kind.${rec.kind}`)} · {rec.dynamic ? t("dynamicTag") : t("staticTag")}</span>
              {rec.deleted_at && <span className="rounded-[10px] border border-red-300 px-1.5 text-[11px] font-semibold text-red-600">{t("deletedTag")}</span>}</div>
            <h1 className="mt-1 truncate text-[20px] font-semibold text-[#0b1f3a]">{rec.name}</h1>
            <p className="truncate text-[13px] text-slate-500">{qrSummary(rec.kind, rec.content ?? {})}</p>
            {rec.dynamic && <p className="mt-1 truncate text-[12.5px] text-[#0f766e]">{`${origin}/q/${rec.code}`.replace(/^https?:\/\//, "")}</p>}
          </div>
          <button type="button" onClick={() => exportQrCodes(createClient(), [rec], "qr")} className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:border-[#14a39a]">{t("exportOne")}</button>
          <Link href={`/dashboard/tools/qr/${rec.id}/edit`} className="whitespace-nowrap rounded-lg bg-[#0b1f3a] px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5">{rec.dynamic ? t("editContent") : t("edit")}</Link>
        </div>
      ) : (
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#cdeee6] bg-white"><QrBadgeArt className="h-6 w-6" /></span>
          <div><h1 className="text-[20px] font-semibold text-[#0b1f3a]">{t("statsTitle")}</h1><p className="text-[13px] text-slate-500">{t("statsHint")}</p></div>
        </div>
      )}
      {versionsBlock}
      {rec && !rec.dynamic && scans.length === 0 ? <p className="mb-4 rounded-xl border border-slate-200 bg-white p-3 text-[13px] text-slate-500">{t("staticNoStats")}</p> : <>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {([7, 30, 90, 0] as Period[]).map((p) => (
          <button key={p} type="button" onClick={() => setPeriod(p)} className={`rounded-[10px] border px-3 py-1 text-[13px] transition-colors ${period === p ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-slate-200 bg-white text-slate-600"}`}>{p ? t("lastDays", { n: p }) : t("allTime")}</button>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[[t("kScansPeriod"), list.length], [t("kUnique"), unique], [t("kToday"), today], [t("lastScan"), ago(scans[0]?.scanned_at ?? null, locale)]].map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border border-slate-200 bg-white px-4 py-3"><span className="block text-[18px] font-bold tabular-nums text-[#0b1f3a]">{v}</span><span className="block text-[12px] text-slate-500">{l}</span></div>
        ))}
      </div>

      <div className={`${card} mb-4`}>
        <h3 className={h3}>{t("perDay")}</h3>
        <div className="flex h-32 items-end gap-[2px]">
          {series.map((x) => (
            <div key={x.d.toISOString()} title={`${x.d.toLocaleDateString(locale, { month: "short", day: "numeric" })} · ${x.n}`} className="group flex h-full flex-1 items-end">
              <div className={`w-full rounded-t-[3px] transition-colors ${x.n ? "bg-[#14a39a] group-hover:bg-[#0f766e]" : "bg-slate-100"}`} style={{ height: `${x.n ? Math.max(6, (x.n / maxN) * 100) : 3}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>{series[0]?.d.toLocaleDateString(locale, { month: "short", day: "numeric" })}</span><span>{t("today")}</span></div>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className={`${card} overflow-hidden p-0`}>
          <div className="flex items-center justify-between px-4 pt-4"><h3 className={h3}>{t("whereFrom")}</h3><span className="mb-3 text-[11.5px] text-slate-400">{t("approxNote")}</span></div>
          <div className="relative z-0 h-[320px]">{mapPlaces.length ? <QrScanMap places={mapPlaces} scansWord={t("scansWord")} /> : <div className="flex h-full items-center justify-center bg-slate-50 text-[13px] text-slate-400">{t("noScansYet")}</div>}</div>
        </div>
        <div className="space-y-4">
          <div className={card}><h3 className={h3}>{t("topPlaces")}</h3>{places.length ? places.slice(0, 7).map((p) => bar(p.label, p.count, places[0].count)) : <p className="text-[13px] text-slate-400">—</p>}</div>
          <div className={card}><h3 className={h3}>{t("devices")}</h3>{devices.length ? devices.map(([l, n]) => bar(l, n, devices[0][1])) : <p className="text-[13px] text-slate-400">—</p>}</div>
        </div>
      </div>

      {!single && topCodes.length > 0 && (
        <div className={`${card} mb-4`}><h3 className={h3}>{t("topCodes")}</h3>
          <div className="grid gap-x-6 sm:grid-cols-2">{topCodes.map(([id, n]) => bar(byId.get(id)?.name ?? "—", n, topCodes[0][1], `/dashboard/tools/qr/${id}`))}</div>
        </div>
      )}

      <div className={card}>
        <h3 className={h3}>{t("history")}</h3>
        {list.length === 0 ? <p className="py-6 text-center text-[13px] text-slate-400">{t("noScansYet")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-400">
                <th className="py-2 pr-3 font-semibold">{t("when")}</th>{!single && <th className="py-2 pr-3 font-semibold">{t("code")}</th>}<th className="py-2 pr-3 font-semibold">{t("where")}</th><th className="py-2 font-semibold">{t("device")}</th></tr></thead>
              <tbody>{list.slice(0, 200).map((s) => (
                <tr key={s.id} className="border-b border-slate-50 last:border-0">
                  <td className="whitespace-nowrap py-2 pr-3 text-slate-700">{fmt(s.scanned_at)}</td>
                  {!single && <td className="max-w-[220px] truncate py-2 pr-3"><Link href={`/dashboard/tools/qr/${s.qr_id}`} className="text-[#0b1f3a] hover:text-[#0f766e]">{byId.get(s.qr_id)?.name ?? "—"}</Link></td>}
                  <td className="py-2 pr-3 text-slate-600">{place(s)}</td>
                  <td className="whitespace-nowrap py-2 text-slate-500">{[s.os, s.browser].filter(Boolean).join(" · ") || "—"}</td>
                </tr>
              ))}</tbody>
            </table>
            {list.length > 200 && <p className="pt-2 text-[12px] text-slate-400">{t("showing200", { n: list.length })}</p>}
          </div>
        )}
      </div>
      </>}
    </div>
  );
}

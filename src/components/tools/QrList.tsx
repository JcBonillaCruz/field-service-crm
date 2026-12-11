"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { exportQrCodes, importQrFile } from "@/lib/qr-backup";
import { useLocale, useTranslations } from "next-intl";
import FloatModal from "@/components/ui/FloatModal";
import { createClient } from "@/lib/supabase/client";
import { QrKind, QrRecord, newShortCode, qrSummary } from "@/lib/qr-codes";
import { KIND_TONE, KindArt, QrBadgeArt } from "@/components/tools/QrArt";
import QrThumb from "@/components/tools/QrThumb";

// =====================================================================
// Paso QR.1 · Mis códigos QR: todo lo creado queda aquí guardado.
// Borrar solo lo quita de la lista: el QR impreso SIGUE funcionando con su última información.
// =====================================================================
export function ago(iso: string | null, locale: string) {
  if (!iso) return "—";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (s < 60) return rtf.format(0, "minute");
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  if (s < 86400 * 30) return rtf.format(-Math.round(s / 86400), "day");
  return new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" });
}

export default function QrList({ codes, needsSql, scans30, showDeleted, companyLogo, companyId, company }: { codes: QrRecord[]; needsSql: boolean; scans30: number; showDeleted: boolean; companyLogo: string | null; companyId: string; company: string }) {
  const t = useTranslations("qr");
  const locale = useLocale();
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<QrKind | "all">("all");
  const [del, setDel] = useState<QrRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  // Paso QR.2: respaldo (.bpqr) — exportar e importar con el mismo enlace corto
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [working, setWorking] = useState(false);
  async function doExport(list: QrRecord[]) { setWorking(true); try { await exportQrCodes(sb, list, company); } finally { setWorking(false); } }
  async function doImport(f: File) {
    setWorking(true); setNote(null);
    try {
      const r = await importQrFile(sb, companyId, f);
      setNote({ ok: r.failed.length === 0, text: t("importDone", { n: r.ok }) + (r.failed.length ? ` ${t("importFailed", { names: r.failed.map((x) => x.name).join(", ") })}` : "") });
      router.refresh();
    } catch { setNote({ ok: false, text: t("importBad") }); } finally { setWorking(false); }
  }
  const kinds = Array.from(new Set(codes.map((c) => c.kind)));
  const list = codes.filter((c) => (kind === "all" || c.kind === kind) && (!q.trim() || `${c.name} ${qrSummary(c.kind, c.content ?? {})} ${c.code}`.toLowerCase().includes(q.trim().toLowerCase())));
  const total = codes.reduce((a, c) => a + (c.scan_count || 0), 0);
  const top = [...codes].sort((a, b) => b.scan_count - a.scan_count)[0];

  async function remove() {
    if (!del) return; setBusy(true);
    await sb.from("qr_codes").update({ deleted_at: new Date().toISOString() }).eq("id", del.id);
    setBusy(false); setDel(null); router.refresh();
  }
  async function restore(c: QrRecord) { await sb.from("qr_codes").update({ deleted_at: null }).eq("id", c.id); router.refresh(); }
  async function duplicate(c: QrRecord) {
    const { data } = await sb.from("qr_codes").insert({ company_id: c.company_id, code: newShortCode(), name: `${c.name} (${t("copyWord")})`, kind: c.kind, dynamic: c.dynamic, content: c.content, target: c.target, design: c.design }).select("id").single();
    if (data) router.push(`/dashboard/tools/qr/${data.id}/edit`);
  }
  const copy = async (c: QrRecord) => { try { await navigator.clipboard.writeText(`${window.location.origin}/q/${c.code}`); setCopied(c.id); setTimeout(() => setCopied(null), 1500); } catch { /* nada */ } };

  if (needsSql) return <div className="p-6"><p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[14px] text-amber-800">{t("needsSql")}</p></div>;

  const kpi = (label: string, value: React.ReactNode, href?: string) => {
    const inner = <><span className="block text-[18px] font-bold tabular-nums text-[#0b1f3a]">{value}</span><span className="block truncate text-[12px] text-slate-500">{label}</span></>;
    return href ? <Link href={href} className="rounded-xl border border-slate-200 bg-white px-4 py-3 transition-all hover:-translate-y-0.5 hover:border-[#9fd9cc] hover:shadow-sm">{inner}</Link>
      : <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">{inner}</div>;
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f4f6f8] px-4 py-5 lg:px-7">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#cdeee6] bg-white"><QrBadgeArt className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1"><h1 className="text-[20px] font-semibold text-[#0b1f3a]">{showDeleted ? t("deletedTitle") : t("myCodes")}</h1>
          <p className="text-[13px] text-slate-500">{showDeleted ? t("deletedHint") : t("listHint")}</p></div>
        <input ref={fileRef} type="file" accept=".bpqr" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) doImport(f); }} />
        <button type="button" disabled={working} onClick={() => fileRef.current?.click()} className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:border-[#14a39a] disabled:opacity-60">{t("import")}</button>
        {codes.length > 0 && <button type="button" disabled={working} onClick={() => doExport(list)} className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:border-[#14a39a] disabled:opacity-60">{t("export")}</button>}
        <Link href="/dashboard/tools/qr/stats" className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:border-[#14a39a]">{t("statsBtn")}</Link>
        <Link href="/dashboard/tools/qr/new" className="whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5">+ {t("newCode")}</Link>
      </div>

      {note && <p className={`mb-3 rounded-xl border px-3 py-2 text-[13px] ${note.ok ? "border-[#cdeee6] bg-[#f3fbf8] text-[#0b3f3b]" : "border-red-200 bg-red-50 text-red-700"}`}>{note.text}</p>}
      {!showDeleted && <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kpi(t("kCodes"), codes.length)}
        {kpi(t("kScans"), total, "/dashboard/tools/qr/stats")}
        {kpi(t("k30"), scans30, "/dashboard/tools/qr/stats")}
        {kpi(t("kTop"), top && top.scan_count ? <span className="text-[15px]">{top.name}</span> : "—", top && top.scan_count ? `/dashboard/tools/qr/${top.id}` : undefined)}
      </div>}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[14px] focus:border-[#0f766e] focus:outline-none sm:w-64" />
        <div className="flex flex-wrap gap-1.5">
          {(["all", ...kinds] as (QrKind | "all")[]).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1 text-[12.5px] transition-colors ${kind === k ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-slate-200 bg-white text-slate-600 hover:border-[#9fd9cc]"}`}>
              {k !== "all" && <KindArt kind={k} className="h-4 w-4" />}{k === "all" ? t("all") : t(`kind.${k}`)}
            </button>
          ))}
        </div>
        <Link href={showDeleted ? "/dashboard/tools/qr" : "/dashboard/tools/qr?deleted=1"} className="ml-auto text-[13px] font-semibold text-slate-500 hover:text-[#0f766e]">{showDeleted ? t("backToList") : t("seeDeleted")}</Link>
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <QrBadgeArt className="mx-auto h-12 w-12" />
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{showDeleted ? t("noDeleted") : t("empty")}</p>
          {!showDeleted && <><p className="mt-1 text-[13px] text-slate-500">{t("emptyHint")}</p>
            <Link href="/dashboard/tools/qr/new" className="mt-4 inline-block rounded-lg bg-[#0b1f3a] px-4 py-2 text-[14px] font-semibold text-white">+ {t("newCode")}</Link></>}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {list.map((c) => (
            <div key={c.id} onClick={() => router.push(`/dashboard/tools/qr/${c.id}`)} role="link" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") router.push(`/dashboard/tools/qr/${c.id}`); }}
              className="group flex cursor-pointer gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#9fd9cc] hover:shadow-md">
              <div className="flex h-28 w-24 shrink-0 items-center justify-center rounded-xl bg-[#f7f9fb] p-1.5"><QrThumb rec={c} companyLogo={companyLogo} className="max-h-full max-w-full" /></div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: KIND_TONE[c.kind]?.bg }}><KindArt kind={c.kind} className="h-4 w-4" /></span>
                  <span className="truncate text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">{t(`kind.${c.kind}`)}</span>
                  <span className={`ml-auto shrink-0 rounded-[10px] border px-1.5 py-[1px] text-[10.5px] font-semibold ${c.dynamic ? "border-[#14a39a] text-[#0f766e]" : "border-slate-300 text-slate-500"}`}>{c.dynamic ? t("dynamicTag") : t("staticTag")}</span>
                </div>
                <p className="mt-1 truncate text-[14.5px] font-semibold text-[#0b1f3a]">{c.name || t(`kind.${c.kind}`)}</p>
                <p className="truncate text-[12.5px] text-slate-500">{qrSummary(c.kind, c.content ?? {}) || "—"}</p>
                <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                  <div className="text-[12px] text-slate-500"><span className="text-[15px] font-bold tabular-nums text-[#0b1f3a]">{c.scan_count}</span> {t("scansWord")}<br />{t("lastScan")}: {ago(c.last_scan_at, locale)}</div>
                  <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                    {showDeleted ? (
                      <button type="button" onClick={() => restore(c)} className="rounded-lg border border-[#14a39a] px-2.5 py-1 text-[12px] font-semibold text-[#0f766e]">{t("restore")}</button>
                    ) : (<>
                      {c.dynamic && <IconBtn title={copied === c.id ? t("copied") : t("copyLink")} onClick={() => copy(c)} d="M9 9h10v11H9zM5 15V4h10" />}
                      <IconBtn title={t("exportOne")} onClick={() => doExport([c])} d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
                      <IconBtn title={t("duplicate")} onClick={() => duplicate(c)} d="M8 8h11v12H8zM5 16V4h11" />
                      <IconBtn title={t("edit")} href={`/dashboard/tools/qr/${c.id}/edit`} d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                      <IconBtn title={t("delete")} onClick={() => setDel(c)} d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" danger />
                    </>)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <FloatModal open={Boolean(del)} onClose={() => setDel(null)} label={t("deleteTitle")} width={420}>
        <div className="p-5">
          <h3 className="text-[17px] font-semibold text-[#0b1f3a]">{t("deleteTitle")}</h3>
          <p className="mt-2 text-[14px] text-slate-600">{t("deleteBody", { name: del?.name ?? "" })}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDel(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-[14px] text-slate-700">{t("cancel")}</button>
            <button type="button" disabled={busy} onClick={remove} className="rounded-lg bg-red-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{t("delete")}</button>
          </div>
        </div>
      </FloatModal>
    </div>
  );
}

function IconBtn({ title, d, onClick, href, danger }: { title: string; d: string; onClick?: () => void; href?: string; danger?: boolean }) {
  const cls = `flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 transition-all hover:scale-110 ${danger ? "hover:border-red-200 hover:bg-red-50 hover:text-red-600" : "hover:border-[#14a39a] hover:bg-[#e9f7f4] hover:text-[#0f766e]"}`;
  const icon = <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
  return href ? <Link href={href} title={title} aria-label={title} className={cls}>{icon}</Link> : <button type="button" title={title} aria-label={title} onClick={onClick} className={cls}>{icon}</button>;
}

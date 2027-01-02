"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PermitRow, TONES, Tone, loadPermits, permitHref, sortPermits, toneOf } from "@/lib/permits";
import { PermitArt, PermitPill, usePermitText } from "@/components/permits/PermitBits";
import AddPermit from "@/components/permits/AddPermit";
import { PermitNext } from "@/components/permits/PermitFlow";
import { onLive } from "@/lib/live";

// Lista viva de permisos (la usan la página, los tableros y la Agenda)
export function usePermitList(companyId: string, on = true) {
  const [list, setList] = useState<PermitRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => { const r = await loadPermits(companyId); setFailed(r === null); if (r) setList(sortPermits(r)); }, [companyId]);
  useEffect(() => {
    if (!on) return;
    load();
    let t: ReturnType<typeof setTimeout>;
    const off = onLive(["city_permits"], () => { clearTimeout(t); t = setTimeout(load, 500); });
    return () => { clearTimeout(t); off(); };
  }, [companyId, load, on]);
  return { list, failed, load };
}
export const permitName = (p: PermitRow) => p.construction_projects?.name ?? [p.jobs?.customer_name || p.jobs?.title || p.jobs?.number].filter(Boolean).join("");
export const permitSub = (p: PermitRow) => [p.jobs?.number, p.jobs?.job_types?.name ?? (p.jobs?.customer_name ? p.jobs?.title : null), p.city].filter(Boolean).join(" · ");
const FILTERS: Tone[] = ["red", "orange", "green"];

// =====================================================================
// Paso M.0b · Trabajos → Permisos: todo lo que falta, en orden de urgencia, con su botón
// =====================================================================
export default function PermitsPage({ companyId }: { companyId: string }) {
  const x = usePermitText(), t = x.t;
  const { list, failed, load } = usePermitList(companyId);
  const [tone, setTone] = useState<Tone | null>(null);
  const [q, setQ] = useState("");
  const [toast, setToast] = useState<{ m: string; err?: boolean } | null>(null);
  const flash = (m: string, err = false) => { setToast({ m, err }); setTimeout(() => setToast((s) => (s?.m === m ? null : s)), 3000); };
  useEffect(() => { const c = new URLSearchParams(window.location.search).get("c") as Tone | null; if (c && FILTERS.includes(c)) setTone(c); }, []);
  const count = useMemo(() => Object.fromEntries(FILTERS.map((k) => [k, (list ?? []).filter((p) => toneOf(p) === k).length])), [list]);
  const taken = useMemo(() => new Set((list ?? []).map((p) => (p.job_id ?? p.project_id) as string)), [list]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list ?? []).filter((p) => (tone ? toneOf(p) === tone : s ? true : toneOf(p) !== "green") && (!s || `${permitName(p)} ${permitSub(p)} ${p.number ?? ""} ${x.kind(p.kind)}`.toLowerCase().includes(s)));
  }, [list, tone, q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div><h1 className="text-[22px] font-bold text-[#0b1f3a]">{t("pageTitle")}</h1><p className="text-[14.5px] text-slate-600">{t("pageSub")}</p></div>
        <AddPermit companyId={companyId} taken={taken} onDone={load} onToast={flash} />
      </div>
      <div className="mb-4 grid grid-cols-3 gap-2.5 sm:gap-4">
        {FILTERS.map((k) => (
          <button key={k} type="button" aria-pressed={tone === k} onClick={() => setTone(tone === k ? null : k)} className="min-w-0 rounded-2xl border-2 bg-white p-3.5 text-left sm:p-5" style={{ borderColor: tone === k ? TONES[k].line : "#e2e8f0" }}>
            <b className="block text-[26px] leading-none sm:text-[30px]" style={{ color: TONES[k].fg }}>{list ? count[k] : "–"}</b>
            <span className="mt-1.5 block text-[13px] font-semibold text-[#0b1f3a] sm:text-[14.5px]">{t(`tile.${k}`)}</span>
          </button>
        ))}
      </div>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <p className="mr-auto text-[14px] font-semibold text-[#0b1f3a]">{t(tone ? `tile.${tone}` : q ? "all" : "todo")}{list ? ` · ${shown.length}` : ""}</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-[14px] text-[#0b1f3a] outline-none focus:border-[#0b1f3a] sm:w-72" />
        </div>
        {failed ? <p className="px-5 py-8 text-center text-[14px] text-slate-600">{t("eLoad")}</p> : !list ? <div className="h-44 animate-pulse bg-slate-50" />
          : !shown.length ? <p className="px-5 py-10 text-center text-[14.5px] text-slate-600">{list.length ? (tone || q ? t("noMatch") : t("allDone")) : t("pageEmpty")}</p> : (
            <ul className="divide-y divide-slate-200">
              {shown.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 border-l-4 px-4 py-4 sm:px-5" style={{ borderLeftColor: TONES[toneOf(p)].line }}>
                  <Link prefetch={false} href={permitHref(p)} className="group flex min-w-0 flex-[3] basis-64 items-center gap-3.5">
                    <PermitArt size={40} tone={toneOf(p)} />
                    <span className="min-w-0"><span className="block truncate text-[15px] font-semibold text-[#0b1f3a] group-hover:underline">{permitName(p)}</span><span className="block truncate text-[13px] text-slate-600">{permitSub(p)}</span></span>
                  </Link>
                  <span className="min-w-0 flex-[2] basis-48"><span className="block text-[14px] font-semibold" style={{ color: TONES[toneOf(p)].fg }}>{x.need(p)}</span><span className="block truncate text-[13px] text-slate-600">{[x.kind(p.kind), p.number].filter(Boolean).join(" · ")}</span></span>
                  <span className="sm:min-w-[170px] sm:text-right [&>span]:sm:justify-end">{p.status === "passed" ? <PermitPill p={p} /> : <PermitNext small p={p} canManage onDone={load} onToast={flash} />}</span>
                </li>
              ))}
            </ul>
          )}
      </section>
      {toast && <div role="status" className={`fixed bottom-5 left-1/2 z-[95] max-w-[92vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg ${toast.err ? "bg-[#be123c]" : "bg-[#0b1f3a]"}`}>{toast.m}</div>}
    </div>
  );
}

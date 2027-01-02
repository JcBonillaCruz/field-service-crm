"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import type { DashboardData } from "@/lib/dashboard-data";
import type { MobileStats } from "@/lib/dashboard-server";
import type { MkRaw } from "@/lib/marketing-roi";
import type { Role } from "@/lib/types";
import FinPicker, { useSelLabel } from "@/components/dashboard/FinPicker";
import { last12, statsIn, type FinSel } from "@/lib/finance-view";
import { today } from "@/lib/sales";

// =====================================================================
// Paso V.9 (26 dic) · Lo pesado de Inicio se pide solo cuando se va a ver, y directo a la base:
//   · FinancesTab    → al abrir la pestaña Finanzas
//   · MarketingLazy  → cuando la tarjeta está por entrar en la pantalla
// Si se vuelve a abrir, sale al instante lo último que se vio mientras llega lo nuevo.
// =====================================================================
const Desktop = dynamic(() => import("@/components/dashboard/DesktopDashboard"), { loading: () => <Bones /> });
const Mobile = dynamic(() => import("@/components/dashboard/Dashboard"), { loading: () => <Bones /> });
const Roi = dynamic(() => import("@/components/finances/MarketingRoi"), { loading: () => <Bone /> });

const Bone = () => <div aria-hidden="true" className="h-28 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />;
const Bones = () => <div className="space-y-3 px-4 py-5 lg:px-8"><Bone /><Bone /><Bone /></div>;

type Counts = { total: number; commercial: number; residential: number };
type Fin = { data: DashboardData; mobile: MobileStats; counts: Counts };
const finSeen = new Map<string, Fin>(), mkSeen = new Map<string, MkRaw>();
const selSeen = new Map<string, FinSel>(); // el periodo escogido se queda al cambiar de pestaña
const MONEY = ["sales_docs", "sales_payments"] as const;

// Trae los datos, los guarda para la próxima vez y los vuelve a pedir si cambia el dinero
function useData<T>(seen: Map<string, T>, key: string, on: boolean, get: () => Promise<T>) {
  const [v, setV] = useState<T | null>(() => seen.get(key) ?? null);
  const [failed, setFailed] = useState(false);
  const fn = useRef(get); fn.current = get;
  const n = useRef(0);
  const load = useCallback(() => {
    const id = ++n.current;
    fn.current().then((r) => { if (id === n.current) { seen.set(key, r); setV(r); setFailed(false); } }, () => { if (id === n.current) setFailed(true); });
  }, [seen, key]);
  useEffect(() => { if (on) load(); return () => { n.current++; }; }, [on, load]);
  const tm = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(tm.current), []);
  useLive(MONEY, () => { if (!on) return; clearTimeout(tm.current); tm.current = setTimeout(load, 1500); });
  return { v, failed };
}

export function FinancesTab({ firstName, companyId, companyName, companyIndex, industry, role, daysLeft, demo, error }: {
  firstName: string; companyId: string; companyName: string; companyIndex: number; industry: string; role: Role; daysLeft: number; demo: boolean; error: string;
}) {
  const { v, failed } = useData<Fin>(finSeen, companyId, true, async () => {
    const sb = createClient();
    const count = (type?: string) => {
      const q = sb.from("customers").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("is_archived", false);
      return (type ? q.eq("customer_type", type) : q).then((r) => r.count ?? 0);
    };
    const { loadDashboard } = await import("@/lib/dashboard-server");
    const [d, total, commercial, residential] = await Promise.all([loadDashboard(sb, companyId), count(), count("commercial"), count("residential")]);
    return { ...d, counts: { total, commercial, residential } };
  });
  const [sel, setSelState] = useState<FinSel>(() => selSeen.get(companyId) ?? last12(today()));
  const setSel = (x: FinSel) => { selSeen.set(companyId, x); setSelState(x); };
  const label = useSelLabel(sel);
  const stats = useMemo(() => (v ? statsIn(v.data, v.mobile, sel, label) : null), [v, sel, label]);
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const f = () => setWide(m.matches);
    f(); m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  if (!v && failed) return <p role="alert" className="mx-4 my-6 rounded-2xl border border-slate-200 bg-white px-5 py-6 text-center text-[14px] text-slate-600 lg:mx-8">{error}</p>;
  if (!v || !stats || wide === null) return <Bones />;
  const picker = <FinPicker sel={sel} label={label} today={today()} onChange={setSel} />;
  return wide
    ? <div className="bg-white"><Desktop firstName={firstName} companyId={companyId} companyName={companyName} companyIndex={companyIndex} demo={demo} real={v.data} stats={stats} sel={sel} picker={picker} embedded /></div>
    : <Mobile firstName={firstName} companyName={companyName} industry={industry} role={role} counts={v.counts} daysLeft={daysLeft} stats={stats} now={v.mobile} picker={picker} embedded />;
}

export function MarketingLazy({ companyId, tz, today }: { companyId: string; tz: string; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); o.disconnect(); } }, { rootMargin: "300px" });
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const { v, failed } = useData<MkRaw>(mkSeen, `${companyId}|${today}`, near, async () => {
    const [{ loadMarketingRaw }, y] = [await import("@/lib/marketing-roi-server"), today.slice(0, 4)];
    const d = new Date(Date.UTC(Number(y), Number(today.slice(5, 7)) - 12, 1)).toISOString().slice(0, 10); // los últimos 12 meses (o todo el año)
    return loadMarketingRaw(createClient(), companyId, [d, `${y}-01-01`].sort()[0], today, tz);
  });
  if (failed && !v) return null;
  return <div ref={box}>{v ? <Roi raw={v} today={today} /> : <Bone />}</div>;
}

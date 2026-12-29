"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import type { SeoClientRow } from "@/lib/seo";
import { ClientCards, sCard, sH2, sLink, sPri, useSeoFmt } from "@/components/seo/SeoBits";

export type SeoHomeData = { today: string; clients: SeoClientRow[] };
// Inicio de una agencia: en lugar de Trabajos y equipo en la calle, cómo va cada cliente
export default function SeoHome({ companyId, first }: { companyId: string; first: SeoHomeData }) {
  const [d, setD] = useState(first);
  const { t } = useSeoFmt(d.today);
  useEffect(() => setD(first), [first]);
  const reload = useCallback(async () => { const { data, error } = await createClient().rpc("seo_clients_page", { p_company: companyId }); if (!error && data) setD(data as SeoHomeData); }, [companyId]);
  useLive(["seo_tasks", "seo_clients", "seo_packages", "sales_docs"], () => reload());
  const rows = d.clients.filter((c) => c.status === "active");
  return (
    <section aria-label={t("clientsMonth")} className="text-[#0b1f3a]">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className={sH2}>{t("clientsMonth")}</h2><Link prefetch={false} href="/dashboard/marketing" className={sLink}>{t("desk")}</Link></div>
      {rows.length ? <ClientCards rows={rows} today={d.today} max={6} /> : (
        <div className={`${sCard} flex flex-col items-center px-6 py-10 text-center`}><p className="text-[15px] font-semibold">{t("emptyT")}</p><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t("emptyS")}</p><Link prefetch={false} href="/dashboard/marketing/clients?new=1" className={`mt-4 ${sPri}`}>{t("newClient")}</Link></div>)}
    </section>
  );
}

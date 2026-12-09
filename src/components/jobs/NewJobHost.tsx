"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadCustomerOptions, loadJobBasics } from "@/lib/jobs-server";
import { addDays, dayStart, timeToMin } from "@/lib/jobs";
import { OFF_SELECT, TimeOff } from "@/lib/time-off";
import NewItemModal, { NewSlot } from "@/components/jobs/NewItemModal";
import { constructionPrefill } from "@/lib/construction-jobs";

type Data = Omit<Awaited<ReturnType<typeof loadJobBasics>>, "needsSql"> & {
  customers: Awaited<ReturnType<typeof loadCustomerOptions>>; offs: TimeOff[]; offReady: boolean;
};

// =====================================================================
// Paso 6.5b — Cualquier "+ New job" del sistema (Home, Dashboard de Jobs, Operations, el "+" del menú,
// "trabajo sin programar" de la bandeja) abre el mismo modal grande en vez de la página completa.
// Los datos se cargan en segundo plano al entrar, así el modal abre al instante. Si todavía no están
// (o abres con Ctrl/Cmd-clic en otra pestaña), se abre la página de siempre.
// =====================================================================
export default function NewJobHost({ companyId, canQuote }: { companyId: string; canQuote: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [slot, setSlot] = useState<NewSlot | null>(null);
  const [toast, setToast] = useState("");
  const dataRef = useRef<Data | null>(null);
  const busy = useRef(false);

  const fetchData = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const sb = createClient();
      const [basics, customers, off] = await Promise.all([
        loadJobBasics(sb, companyId),
        loadCustomerOptions(sb, companyId),
        sb.from("team_time_off").select(OFF_SELECT).eq("company_id", companyId)
          .gt("ends_at", addDays(dayStart(new Date()), -1).toISOString()).order("starts_at").limit(1000),
      ]);
      if (basics.needsSql) return;
      const { needsSql: _n, ...rest } = basics; // eslint-disable-line @typescript-eslint/no-unused-vars
      const d: Data = { ...rest, customers, offs: off.error ? [] : ((off.data ?? []) as TimeOff[]), offReady: !off.error };
      dataRef.current = d;
      setData(d);
    } catch { /* sin datos: se usa la página normal */ } finally { busy.current = false; }
  }, [companyId]);

  // Carga en segundo plano, sin estorbar la pantalla que se está abriendo
  useEffect(() => {
    const id = setTimeout(fetchData, 1200);
    return () => clearTimeout(id);
  }, [fetchData]);

  // Toma los clics a /dashboard/jobs/new (antes que el enlace) y abre el modal
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== "/dashboard/jobs/new") return;
      const q = url.searchParams;
      // Paso C.10f: "Agendar" desde una etapa del proyecto o una orden del taller también abre la ventana flotante
      const cons = (q.get("project") && q.get("stage")) || q.get("cabinet");
      if (!cons && Array.from(q.keys()).some((k) => k !== "unscheduled")) return; // otros casos especiales: página normal
      e.preventDefault();
      e.stopPropagation();
      (async () => {
        let d = dataRef.current;
        if (!d) { await fetchData(); d = dataRef.current; }
        if (!d) { window.location.href = url.toString(); return; }
        const base = Math.max(timeToMin(d.settings.day_start), 8 * 60);
        let extra: NewSlot["extra"] | undefined;
        let day = dayStart(new Date());
        if (cons) {
          const pre = await constructionPrefill(createClient(), companyId, q, /^es/i.test(document.documentElement.lang || navigator.language));
          if (pre) {
            extra = { customer: pre.customer, site: pre.site, title: pre.title, link: pre.link };
            if (pre.start) day = dayStart(new Date(`${pre.start}T00:00`));
          }
        }
        setSlot({ day, startMin: base, endMin: Math.min(24 * 60 - 15, base + d.settings.default_duration_min),
          techId: null, dragged: false, unscheduled: q.get("unscheduled") === "1", extra });
      })();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [companyId, fetchData]);

  const close = useCallback(() => { setSlot(null); fetchData(); }, [fetchData]);

  // Paso 9.3b: "Crear trabajo" desde un lead abre esta misma ventana con cliente, lugar, servicio y hora ya puestos
  useEffect(() => {
    const w = window as unknown as { __bpNewJob?: (q: URLSearchParams) => Promise<boolean> };
    w.__bpNewJob = async (q) => {
      const d = dataRef.current;
      if (!d) return false;
      const customers = await loadCustomerOptions(createClient(), companyId).catch(() => d.customers);
      const fresh = { ...d, customers };
      dataRef.current = fresh; setData(fresh);
      const st = q.get("start") ? new Date(q.get("start")!) : null, en = q.get("end") ? new Date(q.get("end")!) : null;
      const base = Math.max(timeToMin(d.settings.day_start), 8 * 60);
      const sMin = st ? st.getHours() * 60 + st.getMinutes() : base;
      const eMin = en ? en.getHours() * 60 + en.getMinutes() || 24 * 60 - 15 : Math.min(24 * 60 - 15, base + d.settings.default_duration_min);
      setSlot({ day: dayStart(st ?? new Date()), startMin: sMin, endMin: Math.max(eMin, sMin + 15), techId: null, dragged: false, unscheduled: !st,
        extra: { customer: q.get("customer") ?? undefined, lead: q.get("lead") ?? undefined, title: q.get("title") ?? undefined, description: q.get("description") ?? undefined, site: q.get("site") ?? undefined } });
      return true;
    };
    return () => { delete w.__bpNewJob; };
  }, [companyId]);

  return (
    <>
      {slot && data && (
        <NewItemModal companyId={companyId} settings={data.settings} types={data.types} tags={data.tags} team={data.team} templates={data.templates}
          customers={data.customers} offs={data.offs} visits={[]} canQuote={canQuote} offReady={data.offReady} slot={slot} showSlot={false}
          onClose={close}
          onSaved={(msg) => {
            close();
            setToast(msg);
            setTimeout(() => setToast((x) => (x === msg ? "" : x)), 3200);
            router.refresh();
          }} />
      )}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-[98] max-w-[92vw] -translate-x-1/2 rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_14px_36px_rgba(15,40,60,0.25)] animate-[bp-pop-in_0.2s_ease-out]">
          {toast}
        </div>
      )}
    </>
  );
}

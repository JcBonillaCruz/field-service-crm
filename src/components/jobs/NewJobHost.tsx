"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadCustomerOptions, loadJobBasics } from "@/lib/jobs-server";
import { addDays, dayStart, receivesJobs, timeToMin } from "@/lib/jobs";
import { dayKeyIn, safeTz } from "@/lib/finance-period";
import { OFF_SELECT, TimeOff } from "@/lib/time-off";
import PlanForm from "@/components/jobs/plans/PlanForm";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { useTranslations } from "next-intl";
import NewItemModal, { NewSlot } from "@/components/jobs/NewItemModal";
import JobForm, { type JobFormInitial } from "@/components/jobs/JobForm";
import { FormHeader } from "@/components/catalog/FormBits";
import { askConfirm } from "@/lib/confirm";
import { FORM_EVENT, FormTarget, formTarget } from "@/lib/form-window";
import { loadJobEdit } from "@/lib/job-edit-load";
import { type Plan, loadPlans } from "@/lib/maintenance";
import { constructionPrefill } from "@/lib/construction-jobs";

type Data = Omit<Awaited<ReturnType<typeof loadJobBasics>>, "needsSql"> & {
  customers: Awaited<ReturnType<typeof loadCustomerOptions>>; offs: TimeOff[]; offReady: boolean;
};

// Si solo hay una persona que recibe trabajos, ya sale escogida
const only = (d: Data) => { const l = d.team.filter((m) => receivesJobs(m)); return l.length === 1 ? l[0].user_id : null; };

// =====================================================================
// La ÚNICA forma de crear o editar un trabajo o un plan: una ventana flotante encima de la pantalla donde estabas.
// Toma los clics a esas direcciones (ver lib/form-window), los botones que usan openForm() y ?open= en la dirección.
// Al guardar o cerrar te quedas donde diste clic, y la pantalla se actualiza.
// =====================================================================
type Win = { kind: "wait"; label: string } | { kind: "slot"; slot: NewSlot } | { kind: "plan"; plan?: Plan; defaults?: { customer?: string; start?: string } } | { kind: "job"; job: JobFormInitial };
export default function NewJobHost({ companyId, canQuote, pool = false, actor = "" }: { companyId: string; canQuote: boolean; pool?: boolean; actor?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("formWin");
  const tp = useTranslations("pools");
  const [data, setData] = useState<Data | null>(null);
  const [win, setWin] = useState<Win | null>(null);
  const [toast, setToast] = useState("");
  const dataRef = useRef<Data | null>(null);
  const loading = useRef<Promise<void> | null>(null);
  const turn = useRef(0); // si se cierra mientras carga, lo que llegue después ya no abre nada
  const dirty = useRef(false);

  const flash = useCallback((msg: string) => { setToast(msg); setTimeout(() => setToast((x) => (x === msg ? "" : x)), 4200); }, []);
  const fetchData = useCallback(() => {
    loading.current ??= (async () => {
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
      } catch { /* se vuelve a intentar al abrir */ } finally { loading.current = null; }
    })();
    return loading.current;
  }, [companyId]);

  // Carga en segundo plano, sin estorbar la pantalla que se está abriendo
  useEffect(() => {
    const id = setTimeout(fetchData, 1200);
    return () => clearTimeout(id);
  }, [fetchData]);

  const close = useCallback(() => { turn.current++; dirty.current = false; setWin(null); fetchData(); }, [fetchData]);
  // X, Cancelar o Esc: si ya escribió algo, primero pregunta
  const leave = useCallback(async () => {
    if (dirty.current && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), cancelLabel: t("stay") }))) return;
    close();
  }, [close, t]);
  const saved = useCallback((msg: string, date?: string) => {
    close(); flash(msg); router.refresh();
    // La pantalla de donde se abrió puede brincar al día en que quedó (Rutas)
    window.dispatchEvent(new CustomEvent("bp:job-created", { detail: { date } }));
  }, [close, flash, router]);

  const open = useCallback(async (f: FormTarget) => {
    const me = ++turn.current, q = f.q, sb = createClient();
    dirty.current = false;
    const fail = (m: string) => { if (turn.current === me) { setWin(null); flash(m); } };
    if (f.id || !dataRef.current) setWin({ kind: "wait", label: f.kind === "plan" ? t(f.id ? "editPlan" : "newPlan") : t(f.id ? "editJob" : "newJob") });
    try {
      // Lo que se va a editar y las listas, a la vez
      const [plans, job] = await Promise.all([
        f.id && f.kind === "plan" ? loadPlans(sb, companyId) : null,
        f.id && f.kind === "job" ? loadJobEdit(sb, companyId, f.id) : null,
        dataRef.current ? null : fetchData(),
      ]);
      let d = dataRef.current;
      if (turn.current !== me) return;
      if (!d) return fail(t("loadFail"));
      const plan = plans?.plans.find((p) => p.id === f.id);
      if (f.id && !plan && !job) return fail(t("notFound"));
      // Un cliente recién creado todavía no está en la lista que se cargó antes
      const customer = plan?.customer_id ?? job?.customer_id ?? q.get("customer");
      if (customer && !d.customers.some((c) => c.id === customer)) {
        d = { ...d, customers: await loadCustomerOptions(sb, companyId) };
        if (turn.current !== me) return;
        dataRef.current = d; setData(d);
      }
      if (job) return setWin({ kind: "job", job });
      const asked = /^\d{4}-\d{2}-\d{2}$/.test(q.get("day") ?? "") ? q.get("day")! : undefined;
      if (f.kind === "plan") return setWin({ kind: "plan", plan, defaults: plan ? undefined : { customer: q.get("customer") ?? undefined, start: asked } });
      setWin({ kind: "slot", slot: await slotFrom(d, q, asked) });
    } catch { fail(t("loadFail")); }

    async function slotFrom(d: Data, q: URLSearchParams, asked?: string): Promise<NewSlot> {
      const date = (k: string) => { const x = new Date(q.get(k) ?? ""); return Number.isNaN(x.getTime()) ? null : x; };
      const base = Math.max(timeToMin(d.settings.day_start), 8 * 60), st = date("start"), en = date("end"), lead = q.get("lead") ?? undefined;
      const sMin = st ? st.getHours() * 60 + st.getMinutes() : base;
      const eMin = st && en ? en.getHours() * 60 + en.getMinutes() || 24 * 60 - 15 : Math.min(24 * 60 - 15, sMin + d.settings.default_duration_min);
      let day = dayStart(st ?? (asked ? new Date(`${asked}T00:00`) : new Date()));
      let extra: NewSlot["extra"] = { customer: q.get("customer") ?? undefined, lead, title: q.get("title")?.slice(0, 120), description: q.get("description")?.slice(0, 2000), site: q.get("site") ?? undefined };
      // Paso C.10f: "Agendar" desde una etapa del proyecto o una orden del taller: ya lleno y ligado
      if ((q.get("project") && q.get("stage")) || q.get("cabinet")) {
        const pre = await constructionPrefill(sb, companyId, q, /^es/i.test(document.documentElement.lang || navigator.language));
        if (pre) {
          extra = { customer: pre.customer, site: pre.site, title: pre.title, link: pre.link };
          if (pre.start) day = dayStart(new Date(`${pre.start}T00:00`));
        }
      }
      // Un lead sin hora pedida entra "sin programar"
      return { day, startMin: sMin, endMin: Math.max(eMin, sMin + 15), techId: q.get("tech") ?? (pool ? only(d) : null), dragged: false, unscheduled: q.get("unscheduled") === "1" || Boolean(lead && !st), extra };
    }
  }, [companyId, fetchData, flash, pool, t]);

  // Los clics a esas direcciones (antes que el enlace) y los botones
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self")) return;
      const f = formTarget(a.href, window.location.origin);
      if (!f) return;
      e.preventDefault(); // sin detener el clic: los menús de donde salió se cierran solos
      open(f);
    };
    const onForm = (e: Event) => { const f = formTarget(String((e as CustomEvent).detail), window.location.origin); if (f) { e.preventDefault(); open(f); } };
    document.addEventListener("click", onClick, true);
    window.addEventListener(FORM_EVENT, onForm);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener(FORM_EVENT, onForm); };
  }, [open]);
  // ?open= : alguien abrió la dirección directo (otra pestaña, un favorito, un aviso)
  const openRef = useRef(open); openRef.current = open;
  useEffect(() => {
    const u = new URL(window.location.href), f = formTarget(u.searchParams.get("open") ?? "", window.location.origin);
    if (!f) return;
    u.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    openRef.current(f);
  }, [pathname]);
  // Paso 9.3b: "Crear trabajo" desde un lead
  useEffect(() => {
    const w = window as unknown as { __bpNewJob?: (q: URLSearchParams) => Promise<boolean> };
    w.__bpNewJob = async (q) => { await openRef.current({ kind: "job", id: null, q }); return true; };
    return () => { delete w.__bpNewJob; };
  }, []);

  const touch = () => { dirty.current = true; };
  return (
    <>
      {win?.kind === "slot" && data && (
        <NewItemModal companyId={companyId} settings={data.settings} types={data.types} tags={data.tags} team={data.team} templates={data.templates}
          customers={data.customers} offs={data.offs} visits={[]} canQuote={canQuote} offReady={data.offReady} slot={win.slot} showSlot={false}
          onClose={close} onSaved={saved} />
      )}
      {win && win.kind !== "slot" && (
        <PopLayer onClose={leave} label={win.kind === "wait" ? win.label : win.kind === "job" ? t("editJob") : t(win.plan ? "editPlan" : "newPlan")} z={96} className="items-stretch justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-6">
          <div onInput={touch} className="h-[100dvh] w-full overflow-hidden bg-white shadow-[0_30px_80px_rgba(15,40,60,0.35)] sm:h-[min(92dvh,56rem)] sm:max-w-[62rem] sm:rounded-2xl">
            {win.kind === "wait" || !data ? (
              <div className="p-5 sm:p-8" aria-busy="true"><FormHeader title={win.kind === "wait" ? win.label : ""} onClose={close} /><div className="mt-6 space-y-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100" />)}</div></div>
            ) : win.kind === "job" ? (
              <JobForm key={win.job.id} companyId={companyId} settings={data.settings} types={data.types} tags={data.tags} team={data.team} templates={data.templates} customers={data.customers} initial={win.job}
                modal={{ formId: "edit-job", offs: data.offs, onClose: leave, onSaved: (date, on) => saved(t("saved"), on ? date : undefined), onDone: (w) => saved(t(w === "cancelled" ? "jobCancelled" : "jobRestored")) }} />
            ) : (
              <PlanForm key={win.plan?.id ?? "new"} companyId={companyId} actor={actor} settings={data.settings} types={data.types} team={data.team} customers={data.customers} initial={win.plan}
                defaults={{ ...win.defaults, ...(pool ? { weekly: true, duration: 45, tech: only(data) ?? undefined } : {}) }}
                modal={{ onClose: leave, onSaved: async (id) => {
                  const isNew = !win.plan;
                  const { data: v } = await createClient().from("job_visits").select("starts_at, jobs!inner(plan_id)").eq("jobs.plan_id", id).gte("starts_at", dayStart(new Date()).toISOString()).order("starts_at").limit(1).maybeSingle();
                  saved(isNew ? (pool ? tp("planSaved") : t("planCreated")) : t("saved"), isNew && v?.starts_at ? dayKeyIn(safeTz(data.settings.timezone))(v.starts_at as string) : undefined);
                } }} />
            )}
          </div>
        </PopLayer>
      )}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-[98] max-w-[92vw] -translate-x-1/2 rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_14px_36px_rgba(15,40,60,0.25)] animate-[bp-pop-in_0.2s_ease-out]">
          {toast}
        </div>
      )}
    </>
  );
}

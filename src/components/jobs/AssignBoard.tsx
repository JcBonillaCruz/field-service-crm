"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import DatePicker from "@/components/ui/DatePicker";
import { SiteAddress, addDays, addressLine, dayStart, fromIsoDay, isoDay, startOfWeek } from "@/lib/jobs";
import { TechDot } from "@/components/jobs/EventBar";
import { notifyAssigned } from "@/lib/jobs-assign-notify";

import { useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";
import { useJobError } from "@/i18n/useFmt";
export type AssignTech = {
  user_id: string; full_name: string; initials: string; color: string; avatar_url: string | null; email: string | null; phone: string | null; job_title: string | null;
  role?: string; worker_type?: "employee" | "subcontractor";
};
type Row = {
  id: string; job_id: string; status: string; starts_at: string | null; ends_at: string | null; tech_ids: string[]; lead_id: string | null;
  number: string; customer_name: string; customer_phone: string | null; title: string | null; priority: string; site_address: SiteAddress;
  type_name: string | null; type_color: string | null; plan_id: string | null;
};
type Crew = { id: string; name: string; color: string; lead_id: string | null; users: string[] };
type Range = "today" | "tomorrow" | "week" | "date";
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// =====================================================================
// Asignar trabajos: a la izquierda los trabajos, a la derecha los técnicos.
// Arrastra un trabajo y suéltalo en un técnico (en el celular: toca el trabajo y luego el técnico).
// =====================================================================
export default function AssignBoard({ companyId, techs, weekStartsOn }: { companyId: string; techs: AssignTech[]; weekStartsOn: number }) {
  const [range, setRange] = useState<Range>("today");
  const [date, setDate] = useState(isoDay(new Date()));
  const T = useTranslations("assign");
  const tc = useTranslations("common");
  const jt = useJobsTx();
  const { time: fmtTime } = jt;
  const jobError = useJobError();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [tq, setTq] = useState("");
  const [picked, setPicked] = useState<string | null>(null);   // trabajo escogido: tocar personas lo agrega a cada una
  const [listAll, setListAll] = useState(false);                // izquierda: solo sin asignar · o todos (para agregar más personas)
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null); // de qué persona viene (para mover)
  const [over, setOver] = useState<string | null>(null);
  const [pulse, setPulse] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);
  const reqId = useRef(0);
  const [otherUn, setOtherUn] = useState<{ count: number; day: string; visit: string } | null>(null);
  // Paso 10h: equipos de trabajo (asignar el grupo con un toque) y "¿las siguientes visitas también?" en limpiezas recurrentes
  const [crews, setCrews] = useState<Crew[]>([]);
  const [series, setSeries] = useState<{ visit: string; users: string[]; lead: string | null; crew?: string | null; who: string } | null>(null);
  const [seriesBusy, setSeriesBusy] = useState(false);
  useEffect(() => {
    createClient().from("crews").select("id, name, color, lead_id, crew_members ( user_id, is_active )").eq("company_id", companyId).eq("is_active", true).order("position")
      .then(({ data }) => setCrews(((data ?? []) as unknown as { id: string; name: string; color: string; lead_id: string | null; crew_members: { user_id: string | null; is_active: boolean }[] }[])
        .map((c) => ({ id: c.id, name: c.name, color: c.color, lead_id: c.lead_id, users: c.crew_members.filter((m) => m.is_active && m.user_id && techs.some((t) => t.user_id === m.user_id)).map((m) => m.user_id!) }))
        .filter((c) => c.users.length)), () => null);
  }, [companyId, techs]);
  async function applySeries() {
    if (!series) return;
    setSeriesBusy(true);
    const r = await fetch("/api/jobs/assign-series", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visit: series.visit, users: series.users, lead: series.lead, ...(series.crew !== undefined ? { crew: series.crew } : {}) }) }).then((x) => x.json()).catch(() => null);
    setSeriesBusy(false); setSeries(null);
    if (!r || r.error) { flash(T("seriesError"), true); return; }
    flash(T("seriesDone", { n: r.updated ?? 0 }));
    load();
  }
  async function assignCrew(row: Row, c: Crew) {
    const lead = c.lead_id && c.users.includes(c.lead_id) ? c.lead_id : c.users[0];
    await createClient().rpc("visit_set_crew", { p_job: row.job_id, p_visit: row.id, p_crew: c.id }).then(() => null, () => null);
    await setCollaborators(row.id, c.users, lead, T("crewAssigned", { crew: c.name }), lead, false, c.id);
  }

  const [from, to] = useMemo(() => {
    const today = dayStart(new Date());
    if (range === "today") return [today, addDays(today, 1)];
    if (range === "tomorrow") return [addDays(today, 1), addDays(today, 2)];
    if (range === "week") { const s = startOfWeek(today, weekStartsOn); return [s, addDays(s, 7)]; }
    const d = fromIsoDay(date); return [d, addDays(d, 1)];
  }, [range, date, weekStartsOn]);

  // Viene de Operations (tocar un trabajo "Sin asignar"): abre ese día y deja el trabajo ya escogido
  const [fromOps, setFromOps] = useState(false);
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("from") === "ops") setFromOps(true);
    const d = p.get("date");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      const today = isoDay(new Date()), tomorrow = isoDay(addDays(dayStart(new Date()), 1));
      if (d === today) setRange("today"); else if (d === tomorrow) setRange("tomorrow"); else { setDate(d); setRange("date"); }
    }
    wanted.current = p.get("visit");
  }, []);

  const flash = (msg: string, error = false) => { setToast({ msg, error }); setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), error ? 5000 : 2500); };

  const load = useCallback(async () => {
    const id = ++reqId.current;
    const sb = createClient();
    const sel = "id, job_id, status, starts_at, ends_at, job_visit_techs ( user_id, is_lead ), jobs!inner ( number, customer_name, customer_phone, title, priority, site_address, cancelled_at, plan_id, job_types ( name, color ) )";
    const [a, b] = await Promise.all([
      sb.from("job_visits").select(sel).eq("company_id", companyId).eq("status", "unscheduled").limit(500),
      sb.from("job_visits").select(sel).eq("company_id", companyId).in("status", ["scheduled", "on_my_way", "in_progress", "paused"])
        .gte("starts_at", from.toISOString()).lt("starts_at", to.toISOString()).order("starts_at").limit(2000),
    ]);
    if (id !== reqId.current) return;
    if (a.error || b.error) { flash(jobError(a.error ?? b.error), true); setLoading(false); return; }
    type Raw = { id: string; job_id: string; status: string; starts_at: string | null; ends_at: string | null; job_visit_techs: { user_id: string; is_lead: boolean }[];
      jobs: { number: string; customer_name: string; customer_phone: string | null; title: string | null; priority: string; site_address: SiteAddress; cancelled_at: string | null; plan_id: string | null; job_types: { name: string; color: string } | null } };
    const map = (r: Raw): Row => ({
      id: r.id, job_id: r.job_id, status: r.status, starts_at: r.starts_at, ends_at: r.ends_at, tech_ids: r.job_visit_techs.map((t) => t.user_id), lead_id: r.job_visit_techs.find((t) => t.is_lead)?.user_id ?? null,
      number: r.jobs.number, customer_name: r.jobs.customer_name, customer_phone: r.jobs.customer_phone, title: r.jobs.title, priority: r.jobs.priority,
      site_address: r.jobs.site_address, type_name: r.jobs.job_types?.name ?? null, type_color: r.jobs.job_types?.color ?? null, plan_id: r.jobs.plan_id ?? null,
    });
    setRows([...((b.data ?? []) as unknown as Raw[]), ...((a.data ?? []) as unknown as Raw[])].filter((r) => !r.jobs.cancelled_at).map(map));
    setLoading(false);
    // Paso 10h: visitas sin nadie en OTROS días (próximos 60): para no decir "todo asignado" cuando el pendiente es otro día
    const today0 = dayStart(new Date());
    const { data: up } = await sb.from("job_visits").select("id, starts_at, job_visit_techs ( user_id ), jobs!inner ( cancelled_at )").eq("company_id", companyId)
      .eq("status", "scheduled").gte("starts_at", today0.toISOString()).lt("starts_at", addDays(today0, 60).toISOString()).order("starts_at").limit(1000);
    if (id !== reqId.current) return;
    type Up = { id: string; starts_at: string; job_visit_techs: { user_id: string }[]; jobs: { cancelled_at: string | null } };
    const others = ((up ?? []) as unknown as Up[]).filter((v) => !v.jobs.cancelled_at && !v.job_visit_techs.length && (new Date(v.starts_at) < from || new Date(v.starts_at) >= to));
    setOtherUn(others.length ? { count: others.length, day: isoDay(new Date(others[0].starts_at)), visit: others[0].id } : null);
  }, [companyId, from, to]);

  useEffect(() => { setLoading(true); load(); }, [load]);
  useEffect(() => {
    const id = wanted.current;
    if (!id || loading || !rows.some((r) => r.id === id)) return;
    wanted.current = null;
    if (rows.find((r) => r.id === id)?.tech_ids.length) setListAll(true); // ya tiene gente: se ve en "Todos" para cambiarla
    setPicked(id);
    setTimeout(() => document.querySelector(`[data-visit="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  }, [rows, loading]);
  useEffect(() => {
    const sb = createClient();
    let t: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(t); t = setTimeout(load, 500); };
    const ch = sb.channel(`assign-${companyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "job_visit_techs", filter: `company_id=eq.${companyId}` }, again)
      .on("postgres_changes", { event: "*", schema: "public", table: "job_visits", filter: `company_id=eq.${companyId}` }, again)
      .subscribe();
    return () => { clearTimeout(t); sb.removeChannel(ch); };
  }, [companyId, load]);

  // Colaboradores múltiples (Paso 5.3):
  //   · soltar un trabajo en una persona la AGREGA (los que ya estaban se quedan)
  //   · arrastrarlo de una persona a otra lo MUEVE (sale de la primera, entra en la segunda)
  //   · la X o soltarlo a la izquierda quita solo a esa persona
  async function setCollaborators(rowId: string, next: string[], lead: string | null, message: string, pulseId: string | null, keepPicked = false, crewId?: string) {
    const row = rows.find((r) => r.id === rowId); if (!row) return;
    const before = row.tech_ids, beforeLead = row.lead_id;
    if (before.length === next.length && before.every((t) => next.includes(t))) return;
    const newLead = lead && next.includes(lead) ? lead : next[0] ?? null;
    setRows((rs) => rs.map((r) => (r.id === rowId ? { ...r, tech_ids: next, lead_id: newLead } : r)));
    // Al agregar a alguien el trabajo queda escogido: así puedes agregar más personas con un toque
    setPicked(keepPicked ? rowId : null);
    const { error } = await createClient().rpc("visit_set_collaborators", { p_visit: rowId, p_users: next, p_lead: newLead });
    if (error) { setRows((rs) => rs.map((r) => (r.id === rowId ? { ...r, tech_ids: before, lead_id: beforeLead } : r))); setPicked(null); flash(jobError(error), true); return; }
    if (pulseId) { setPulse(pulseId); setTimeout(() => setPulse((p) => (p === pulseId ? null : p)), 700); }
    flash(message);
    // Solo a quien se AGREGA al trabajo le llega su aviso (campana + push + correo). Mover o quitar no avisa a nadie.
    const added = next.filter((t) => !before.includes(t));
    if (added.length) notifyAssigned({ visitId: rowId }, added).then((why) => { if (why) flash(T("notNotified", { m: message, why }), true); });
    // Limpieza recurrente: pregunta si las siguientes visitas van con la misma gente (o cada visita se elige aparte)
    if (row.plan_id && next.length) {
      const who = crewId ? crews.find((c) => c.id === crewId)?.name ?? "" : next.map((x) => nameOf(x).split(" ")[0]).join(", ");
      setSeries({ visit: rowId, users: next, lead: newLead, ...(crewId ? { crew: crewId } : {}), who });
    }
  }
  const nameOf = (id: string) => techs.find((t) => t.user_id === id)?.full_name ?? T("collaborator");
  const label = (r: Row) => r.customer_name || r.number;
  function addTo(rowId: string, techId: string) {
    const r = rows.find((x) => x.id === rowId); if (!r) return;
    if (r.tech_ids.includes(techId)) { setPicked(rowId); return flash(T("already", { name: nameOf(techId), job: label(r) })); }
    setCollaborators(rowId, [...r.tech_ids, techId], r.lead_id ?? techId, r.tech_ids.length ? T("added", { name: nameOf(techId), job: label(r) }) : `${label(r)} → ${nameOf(techId)}`, techId, true);
  }
  function moveTo(rowId: string, fromId: string, toId: string) {
    const r = rows.find((x) => x.id === rowId); if (!r || fromId === toId) return;
    if (r.tech_ids.includes(toId)) return removeFrom(rowId, fromId);
    const next = r.tech_ids.map((t) => (t === fromId ? toId : t));
    setCollaborators(rowId, next, r.lead_id === fromId ? toId : r.lead_id, T("movedFrom", { job: label(r), a: nameOf(fromId), b: nameOf(toId) }), toId);
  }
  function removeFrom(rowId: string, techId: string) {
    const r = rows.find((x) => x.id === rowId); if (!r) return;
    const next = r.tech_ids.filter((t) => t !== techId);
    setCollaborators(rowId, next, r.lead_id === techId ? next[0] ?? null : r.lead_id, next.length ? T("removed", { name: nameOf(techId), job: label(r) }) : T("unassigned", { job: label(r) }), null);
  }
  // Tocar (celular): el trabajo elegido se agrega a la persona
  const assign = (rowId: string, techId: string | null) => { if (techId) addTo(rowId, techId); };

  // Orden de los técnicos (se arrastran para acomodarlos; se guarda en este navegador)
  const ORDER_KEY = `bp-assign-order-${companyId}`;
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => { try { setOrder(JSON.parse(localStorage.getItem(ORDER_KEY) || "[]")); } catch { /* */ } }, [ORDER_KEY]);
  function moveTech(id: string, beforeId: string) {
    if (id === beforeId) return;
    const base = sortedTechs.map((t) => t.user_id).filter((x) => x !== id);
    const i = base.indexOf(beforeId);
    base.splice(i < 0 ? base.length : i, 0, id);
    setOrder(base);
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(base)); } catch { /* */ }
  }

  // A la izquierda SOLO los que no tienen técnico: al asignarlo desaparece (así no se asigna dos veces)
  const shownJobs = useMemo(() => {
    const term = fold(q.trim());
    return rows.filter((r) => (listAll || r.tech_ids.length === 0)
      && (!term || fold(`${r.number} ${r.customer_name} ${r.customer_phone ?? ""} ${r.title ?? ""} ${addressLine(r.site_address)}`).includes(term)));
  }, [rows, q, listAll]);
  const hours = (id: string) => rows.filter((r) => r.tech_ids.includes(id) && r.starts_at && r.ends_at)
    .reduce((a, r) => a + (new Date(r.ends_at!).getTime() - new Date(r.starts_at!).getTime()) / 3600000, 0);
  const sortedTechs = useMemo(() => {
    const pos = new Map(order.map((id, i) => [id, i]));
    return [...techs].sort((x, y) => (pos.get(x.user_id) ?? 9999) - (pos.get(y.user_id) ?? 9999) || x.full_name.localeCompare(y.full_name));
  }, [techs, order]);
  const shownTechs = useMemo(() => {
    const term = fold(tq.trim()), digits = tq.replace(/\D/g, "");
    return sortedTechs.filter((t) => !term || fold(`${t.full_name} ${t.email ?? ""} ${t.job_title ?? ""}`).includes(term) || (digits.length >= 3 && (t.phone ?? "").replace(/\D/g, "").includes(digits)));
  }, [sortedTechs, tq]);
  const pickedRow = rows.find((r) => r.id === picked);

  // Arrastrar: "job:<visita>" (trabajo) o "tech:<técnico>" (acomodar técnicos)
  const onDropTech = (e: React.DragEvent, techId: string) => {
    e.preventDefault(); setOver(null); setDragId(null);
    const data = e.dataTransfer.getData("text/plain");
    if (data.startsWith("tech:")) moveTech(data.slice(5), techId);
    else if (data.startsWith("job:")) {
      const [, rowId, fromId] = data.split(":");
      if (fromId && !(e.ctrlKey || e.altKey || e.metaKey)) moveTo(rowId, fromId, techId); else addTo(rowId, techId);
    }
  };
  const jobDrag = (id: string, fromId?: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.stopPropagation(); e.dataTransfer.setData("text/plain", fromId ? `job:${id}:${fromId}` : `job:${id}`); e.dataTransfer.effectAllowed = "move"; setDragId(id); setDragFrom(fromId ?? null); },
    onDragEnd: () => { setDragId(null); setDragFrom(null); setOver(null); },
  });

  const rangeBtn = (k: Range, label: string) => (
    <button type="button" onClick={() => setRange(k)}
      className={`rounded-md px-3 py-1.5 text-[13px] font-semibold transition-all ${range === k ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500 hover:text-[#0b1f3a]"}`}>{label}</button>
  );
  const search = (value: string, set: (v: string) => void, ph: string) => (
    <div className="relative min-w-0 flex-1">
      <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
      <input value={value} onChange={(e) => set(e.target.value)} placeholder={ph}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-[14px] focus:border-[#0f766e] focus:bg-white focus:outline-none" />
    </div>
  );

  return (
    <div data-tour="assign" className="flex min-h-[calc(100dvh-4rem)] flex-col bg-[#f4f6f8] lg:h-[calc(100dvh-4rem)]">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-6">
        <div className="mr-auto">
          {fromOps && <a href="/dashboard/jobs/operations" className="mb-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-[#0f766e] hover:underline">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 5 7.5 10l5 5" /></svg>{T("back")}</a>}
          <h1 className="text-[20px] font-semibold tracking-tight text-[#0b1f3a]">{T("title")}</h1>
          <p className="hidden text-[13px] text-slate-500 sm:block">{T("intro")}</p>
          <p className="text-[13px] text-slate-500 sm:hidden">{T("introMobile")}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="flex rounded-lg bg-slate-100 p-0.5">{rangeBtn("today", T("today"))}{rangeBtn("tomorrow", T("tomorrow"))}{rangeBtn("week", T("week"))}</div>
          <div className="w-36 sm:w-44" onClick={() => setRange("date")}><DatePicker value={range === "date" ? date : ""} placeholder={T("pickDay")} onChange={(v) => { setDate(v); setRange("date"); }} /></div>
        </div>
      </div>

      {/* Mitad y mitad: trabajos sin técnico | técnicos */}
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 p-3 lg:grid-cols-2 lg:p-5">
        <section
          onDragOver={(e) => { if (dragId && dragFrom) { e.preventDefault(); setOver("__left"); } }}
          onDragLeave={() => setOver((o) => (o === "__left" ? null : o))}
          onDrop={(e) => { e.preventDefault(); setOver(null); setDragId(null); setDragFrom(null); const [k, rowId, fromId] = e.dataTransfer.getData("text/plain").split(":"); if (k === "job" && fromId) removeFrom(rowId, fromId); }}
          className={`flex min-h-0 min-w-0 flex-col rounded-2xl border bg-white transition-colors ${over === "__left" ? "border-[#f59e0b] bg-[#fffaf0]" : "border-slate-200"}`}>
          <div className="flex items-center gap-2 border-b border-slate-100 p-3">
            <p className="shrink-0 text-[14px] font-semibold text-[#0b1f3a]">{T("toAssign")} <span className={`ml-1 rounded-full px-2 py-0.5 text-[12px] ${shownJobs.length ? "bg-[#fff4e0] text-[#b45309]" : "bg-slate-100 text-slate-400"}`}>{rows.filter((r) => !r.tech_ids.length).length}</span></p>
            {search(q, setQ, T("searchJobs"))}
          </div>
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
            <div className="flex shrink-0 rounded-full bg-slate-100 p-1">
              {([[false, T("fUnassigned"), "M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 20a6.5 6.5 0 0 1 11-4.7M17 15h5"], [true, T("fAll"), "M4 6h16M4 12h16M4 18h16"]] as [boolean, string, string][]).map(([v, l, d]) => (
                <button key={l} type="button" onClick={() => setListAll(v)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-all ${listAll === v ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500 hover:text-[#0b1f3a]"}`}>
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>{l}
                </button>
              ))}
            </div>
            <p className="hidden min-w-0 truncate text-[12px] text-slate-500 sm:block">{listAll ? T("hintAll") : T("hintUn")}</p>
          </div>
          <div className="min-h-[12rem] flex-1 overflow-y-auto p-3">
            {over === "__left" && <p className="mb-2 rounded-lg border-2 border-dashed border-[#f59e0b] py-2 text-center text-[13px] font-semibold text-[#b45309]">{T("dropOff", { name: dragFrom ? nameOf(dragFrom) : T("thisPerson") })}</p>}
            {loading ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-[4.6rem] animate-pulse rounded-xl bg-slate-100" />)}</div>
            ) : shownJobs.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e7f6f1] text-[#0f766e]"><svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5 9.5 17 19 7" /></svg></span>
                <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{q ? T("noMatch") : T("allHave")}</p>
                <p className="mt-1 text-[13px] text-slate-500">{T("emptyHint")}</p>
                {!q && otherUn && (
                  <button type="button" onClick={() => { wanted.current = otherUn.visit; setDate(otherUn.day); setRange("date"); }}
                    className="mx-auto mt-4 flex max-w-md items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-left transition-colors hover:bg-amber-100">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[15px] font-bold text-white">{otherUn.count}</span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold text-[#7c2d12]">{T("otherUn", { n: otherUn.count })}</span>
                      <span className="block text-[12.5px] text-amber-800">{T("otherUnNext", { day: fromIsoDay(otherUn.day).toLocaleDateString(jt.tag, { weekday: "long", month: "short", day: "numeric" }) })} →</span>
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
                {shownJobs.map((r) => {
                  const s = r.starts_at ? new Date(r.starts_at) : null;
                  const sel = picked === r.id;
                  return (
                    <div key={r.id} data-visit={r.id} {...jobDrag(r.id)} onClick={() => setPicked(sel ? null : r.id)}
                      className={`group cursor-grab select-none rounded-xl border bg-white px-3 py-2 transition-all duration-100 active:cursor-grabbing ${sel ? "border-[#0f766e] ring-4 ring-[#14a39a]/15" : "border-slate-200 hover:-translate-y-0.5 hover:border-[#14a39a] hover:shadow-[0_8px_18px_rgba(15,40,60,0.09)]"} ${dragId === r.id ? "opacity-40" : ""}`}
                      style={{ borderTop: `3px solid ${r.type_color ?? "#94a3b8"}` }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-slate-500">{s ? `${jt.monthDay(s)} · ${fmtTime(s)}` : T("noDate")}</span>
                        {(r.priority === "urgent" || r.priority === "high") && <span className={`rounded-full px-1.5 text-[10px] font-bold uppercase ${r.priority === "urgent" ? "bg-[#ffe4e6] text-[#be123c]" : "bg-[#fff4e0] text-[#b45309]"}`}>{jt.priority(r.priority)}</span>}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[14px] font-semibold text-[#0b1f3a]"><span className="min-w-0 flex-1 truncate">{r.customer_name || r.number}</span>
                        {r.tech_ids.length > 0 && <span className="flex shrink-0 -space-x-1">{r.tech_ids.slice(0, 3).map((x) => { const o = techs.find((y) => y.user_id === x); return o ? <TechDot key={x} t={o} size={18} /> : null; })}</span>}</p>
                      <p className="truncate text-[12px] text-slate-500">{[r.type_name ?? r.title, addressLine(r.site_address).split(",")[0]].filter(Boolean).join(" · ") || `#${r.number}`}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="flex min-h-0 min-w-0 flex-col rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 p-3">
            <p className="shrink-0 text-[14px] font-semibold text-[#0b1f3a]">{T("collabs")} <span className="font-normal text-slate-400">({techs.length})</span></p>
            {search(tq, setTq, T("searchTech"))}
          </div>
          <div className="min-h-[12rem] flex-1 overflow-y-auto p-3">
            {techs.length === 0 && <p className="px-3 py-10 text-center text-[13.5px] text-slate-500">{T("noCollabs")}</p>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-2.5">
              {shownTechs.map((t) => {
                const mine = rows.filter((r) => r.tech_ids.includes(t.user_id)).sort((x, y) => (x.starts_at ?? "z").localeCompare(y.starts_at ?? "z"));
                const n = mine.length, h = hours(t.user_id), isOver = over === t.user_id;
                return (
                  <div key={t.user_id}
                    onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== t.user_id) setOver(t.user_id); }}
                    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === t.user_id ? null : o)); }}
                    onDrop={(e) => onDropTech(e, t.user_id)}
                    className={`rounded-xl border transition-all duration-150 ${isOver ? "scale-[1.02] border-[#0f766e] bg-[#f3fbf8] shadow-[0_12px_26px_rgba(15,118,110,0.18)]" : picked ? "border-dashed border-[#14a39a] bg-white" : "border-slate-200 bg-white hover:shadow-[0_6px_16px_rgba(15,40,60,0.06)]"}`}
                    style={{ borderTop: `3px solid ${t.color}` }}>
                    <div draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", `tech:${t.user_id}`); e.dataTransfer.effectAllowed = "move"; }}
                      onClick={() => picked && assign(picked, t.user_id)}
                      className={`flex items-center gap-2.5 px-3 py-2.5 ${picked ? "cursor-pointer" : "cursor-grab"}`} title={T("dragReorder")}>
                      <TechDot t={t} size={34} ring={false} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5"><span className="truncate text-[14px] font-semibold text-[#0b1f3a]">{t.full_name}</span>
                          {t.role === "owner" && <span className="shrink-0 rounded-full bg-[#0b1f3a] px-1.5 py-px text-[10px] font-semibold text-white">{T("owner")}</span>}
                          {t.worker_type === "subcontractor" && <span className="shrink-0 rounded-full bg-[#fff7ed] px-1.5 py-px text-[10px] font-semibold text-[#c2410c] ring-1 ring-[#fed7aa]">{T("sub")}</span>}</span>
                        <span className="block truncate text-[11.5px] text-slate-500">{[t.job_title, t.phone].filter(Boolean).join(" · ") || t.email}</span>
                      </span>
                      <span className="text-right">
                        <span className={`inline-flex min-w-[1.9rem] items-center justify-center rounded-full px-2 py-0.5 text-[13px] font-bold ${n ? "bg-[#0f766e] text-white" : "bg-slate-100 text-slate-400"} ${pulse === t.user_id ? "animate-[bp-pop-in_0.5s_ease-out]" : ""}`}>{n}</span>
                        {h > 0 && <span className="block text-[10.5px] text-slate-400">{h.toFixed(1)}h</span>}
                      </span>
                    </div>
                    {picked && pickedRow && (pickedRow.tech_ids.includes(t.user_id)
                      ? <p className="flex items-center gap-1.5 border-t border-dashed border-[#bfe7de] bg-[#f3fbf8] px-3 py-1.5 text-[12px] font-semibold text-[#0f766e]">
                          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3 3 7-7" /></svg>{T("onX", { job: pickedRow.customer_name || pickedRow.number })}</p>
                      : <button type="button" onClick={() => assign(picked, t.user_id)} className="flex w-full items-center gap-1.5 border-t border-dashed border-[#bfe7de] px-3 py-1.5 text-left text-[12px] font-semibold text-[#0f766e] transition-colors hover:bg-[#f3fbf8]">
                          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>
                          {pickedRow.tech_ids.length ? T("addHelper", { job: pickedRow.customer_name || pickedRow.number }) : T("assignX", { job: pickedRow.customer_name || pickedRow.number })}</button>)}
                    <div className="space-y-1 border-t border-slate-100 px-2 py-2">
                      {mine.length === 0 && <p className="px-1 py-1.5 text-center text-[12px] text-slate-400">{isOver ? T("dropAssign") : T("noJobsDrop")}</p>}
                      {mine.map((r) => (
                        <div key={r.id} {...jobDrag(r.id, t.user_id)} title={T("dragHint")}
                          className={`flex cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] transition-colors active:cursor-grabbing hover:bg-slate-50 ${dragId === r.id ? "opacity-40" : ""}`}
                          style={{ background: `${r.type_color ?? "#94a3b8"}12` }}>
                          <span className="w-14 shrink-0 font-semibold text-slate-500">{r.starts_at ? fmtTime(new Date(r.starts_at)) : T("noDate")}</span>
                          <span className="min-w-0 flex-1 truncate text-[#0b1f3a]">{r.customer_name || r.number}</span>
                          {r.tech_ids.length > 1 && (
                            <span title={T("with", { names: r.tech_ids.filter((x) => x !== t.user_id).map(nameOf).join(", ") })} className="flex shrink-0 -space-x-1">
                              {r.tech_ids.filter((x) => x !== t.user_id).slice(0, 2).map((x) => { const o = techs.find((y) => y.user_id === x); return o ? <TechDot key={x} t={o} size={16} /> : null; })}
                            </span>
                          )}
                          {r.lead_id === t.user_id && r.tech_ids.length > 1 && <span title={T("lead")} className="shrink-0 text-[10px] font-bold uppercase text-[#0f766e]">{T("lead")}</span>}
                          <button type="button" onClick={(e) => { e.stopPropagation(); setPicked(picked === r.id ? null : r.id); }} title={T("addMore")} aria-label={T("addMore")}
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all hover:scale-110 ${picked === r.id ? "bg-[#0f766e] text-white" : "text-[#0f766e] hover:bg-[#d7f1eb]"}`}>
                            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>
                          </button>
                          <button type="button" onClick={() => removeFrom(r.id, t.user_id)} title={T("takeOff", { name: t.full_name })} aria-label={T("takeOff", { name: t.full_name })}
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition-all hover:rotate-90 hover:bg-red-50 hover:text-red-600">
                            <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {picked && pickedRow && (
        <div className="fixed inset-x-3 bottom-4 z-40 flex items-center gap-3 rounded-2xl bg-[#0b1f3a] px-4 py-3 text-white shadow-2xl animate-[bp-pop-in_0.2s_ease-out] lg:left-auto lg:right-8 lg:w-[26rem]">
          {pickedRow.tech_ids.length ? (
            <>
              <span className="flex shrink-0 -space-x-1.5">{pickedRow.tech_ids.slice(0, 4).map((x) => { const o = techs.find((y) => y.user_id === x); return o ? <TechDot key={x} t={o} size={24} /> : null; })}</span>
              <p className="min-w-0 flex-1 text-[13.5px] leading-snug"><b className="block truncate">{pickedRow.customer_name || pickedRow.number}</b>
                <span className="text-white/75">{T("needMore")}</span></p>
              <button type="button" onClick={() => setPicked(null)} className="rounded-lg bg-white px-3 py-1.5 text-[13px] font-semibold text-[#0b1f3a] hover:bg-[#e9f7f4]">{tc("done")}</button>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px]">{T.rich("nowTap", { job: pickedRow.customer_name || pickedRow.number, b: (c) => <b>{c}</b> })}</p>
                {crews.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-white/60">{T("orCrew")}</span>
                    {crews.map((c) => (
                      <button key={c.id} type="button" onClick={() => assignCrew(pickedRow, c)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12.5px] font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                        <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.name} <span className="text-white/60">· {c.users.length}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" onClick={() => setPicked(null)} className="text-[13px] font-semibold text-white/70">{tc("cancel")}</button>
            </>
          )}
        </div>
      )}
      {series && (
        <div className="fixed inset-0 z-[96] flex items-end justify-center bg-[#0b1f3a]/40 p-3 sm:items-center" onClick={() => !seriesBusy && setSeries(null)}>
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-[bp-pop-in_0.2s_ease-out]">
            <p className="text-[17px] font-semibold text-[#0b1f3a]">{T("seriesTitle")}</p>
            <p className="mt-1 text-[14px] text-slate-600">{T.rich("seriesBody", { who: series.who, b: (c) => <b>{c}</b> })}</p>
            <div className="mt-4 grid gap-2">
              <button type="button" disabled={seriesBusy} onClick={applySeries} className="rounded-xl bg-[#0f766e] px-4 py-3 text-left text-white hover:bg-[#0b5f59] disabled:opacity-60">
                <span className="block text-[14.5px] font-semibold">{seriesBusy ? tc("saving") : T("seriesAll")}</span>
                <span className="block text-[12.5px] text-white/75">{T("seriesAllHint")}</span>
              </button>
              <button type="button" disabled={seriesBusy} onClick={() => setSeries(null)} className="rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-slate-50">
                <span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{T("seriesOne")}</span>
                <span className="block text-[12.5px] text-slate-500">{T("seriesOneHint")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && <div role="status" className={`fixed ${picked ? "bottom-24" : "bottom-5"} left-1/2 z-[95] max-w-[92vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg animate-[bp-pop-in_0.2s_ease-out] ${toast.error ? "bg-[#be123c]" : "bg-[#0b1f3a]"}`}>{toast.msg}</div>}
    </div>
  );
}

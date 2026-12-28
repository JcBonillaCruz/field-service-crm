"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

// =====================================================================
// Paso V.4 (25 dic 2026) · Actualización en vivo LIGERA.
// Antes cada pantalla abría su propia conexión "postgres_changes" y la base de datos leía los cambios unas 10 veces por segundo
// todo el día (78 % de su trabajo). Ahora la base manda un avisito a la compañía SOLO cuando algo cambió
// (triggers bp_live → realtime.send) y hay UNA conexión por persona, que abre LiveSync.
// El aviso no trae datos del cliente ni montos: solo qué tabla cambió y el id del trabajo/proyecto/persona.
// La pantalla vuelve a pedir lo suyo con los permisos de siempre.
//   useLive(["jobs", "job_visits"], cb)                       → toda la compañía
//   useLive(["job_forms"], cb, { job: jobId })                 → solo ese trabajo
// =====================================================================
export type LiveTable =
  | "sales_docs" | "sales_payments" | "sales_activity" | "jobs" | "job_visits" | "job_visit_techs" | "job_phases" | "job_photos" | "job_reports"
  | "job_file_comments" | "job_forms" | "job_messages" | "job_notices" | "alert_seen" | "team_time_off" | "leads" | "tech_last_location" | "tech_time_entries" | "city_permits" | "job_alerts" | "inventory_alerts" | "pools" | "pool_visits" | "tree_visits" | "tree_jobs" | "seo_packages" | "seo_clients" | "seo_tasks" | "seo_links" | "seo_messages" | "seo_approvals" | "seo_time" | "seo_sources" | "seo_audits" | "seo_exams";
// t = tabla · o = INSERT/UPDATE/DELETE · j = trabajo · p = proyecto · u = persona · r = el cliente acaba de pedir otra fecha
export type LiveMsg = { t: LiveTable; o?: string; j?: string; p?: string; u?: string; r?: boolean };
type Only = { job?: string | null; project?: string | null; user?: string | null; op?: string };
type Listener = { tables: readonly LiveTable[]; only?: Only; cb: (m: LiveMsg | null) => void };

const listeners = new Set<Listener>();
// Un aviso sin ese dato sirve para todos (mejor recargar de más que quedarse con algo viejo)
const same = (want: string | null | undefined, got: string | undefined) => !want || !got || want === got;

function emit(m: LiveMsg) {
  listeners.forEach((l) => {
    if (l.tables.includes(m.t) && same(l.only?.job, m.j) && same(l.only?.project, m.p) && same(l.only?.user, m.u) && same(l.only?.op, m.o)) l.cb(m);
  });
}
// Se cortó y volvió la conexión: pudo perderse algún aviso → todos se ponen al día una vez
const catchUp = () => listeners.forEach((l) => l.cb(null));

export function onLive(tables: readonly LiveTable[], cb: (m: LiveMsg | null) => void, only?: Only): () => void {
  const l: Listener = { tables, cb, only };
  listeners.add(l);
  return () => { listeners.delete(l); };
}

// Para componentes: siempre llama a la última versión de cb, sin volver a conectarse
export function useLive(tables: readonly LiveTable[], cb: (m: LiveMsg | null) => void, only?: Only) {
  const ref = useRef(cb);
  ref.current = cb;
  const key = `${tables.join()}|${only?.job ?? ""}|${only?.project ?? ""}|${only?.user ?? ""}|${only?.op ?? ""}`;
  useEffect(() => onLive(tables, (m) => ref.current(m), only), [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

// La única conexión (la abre LiveSync una vez por compañía)
export function connectLive(companyId: string): () => void {
  const sb = createClient();
  let stop = false, wasDown = false;
  let ch: ReturnType<typeof sb.channel> | null = null; // canal de la compañía
  let mine: ReturnType<typeof sb.channel> | null = null; // canal de la persona (avisos que cerró en otro aparato)
  const drop = () => { const a = ch, b = mine; ch = mine = null; if (a) sb.removeChannel(a); if (b) sb.removeChannel(b); };
  let retry: ReturnType<typeof setTimeout> | undefined;
  const open = async () => {
    const { data } = await sb.auth.getSession();
    if (stop || !data.session) return;
    await sb.realtime.setAuth(); // canal privado: solo miembros activos de la compañía
    if (stop) return;
    const own = sb.channel(`co:${companyId}`, { config: { private: true } })
      .on("broadcast", { event: "c" }, ({ payload }) => emit(payload as LiveMsg));
    ch = own;
    own.subscribe((status) => {
      if (stop || ch !== own) return; // ya se cambió por otra conexión
      if (status === "SUBSCRIBED") { if (wasDown) { wasDown = false; catchUp(); } }
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        wasDown = true;
        clearTimeout(retry);
        retry = setTimeout(() => { drop(); void open(); }, 8000 + Math.random() * 4000);
      }
    });
    mine = sb.channel(`us:${data.session.user.id}`, { config: { private: true } })
      .on("broadcast", { event: "c" }, ({ payload }) => emit(payload as LiveMsg));
    mine.subscribe();
  };
  void open();
  return () => { stop = true; clearTimeout(retry); drop(); };
}

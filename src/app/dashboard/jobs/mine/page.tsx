import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { leadSuppliesBadge } from "@/lib/crew-supplies";
import { myToolsBadge } from "@/lib/work-tools";
import { financeContext } from "@/lib/payroll-server";
import MyJobs, { type MyJobsInitial } from "@/components/jobs/tech/MyJobs";
import type { PoolDay } from "@/lib/pool-routes";
import { headers } from "next/headers";
import { addDaysIso, dayKeyIn, safeTz, tzMidnight } from "@/lib/finance-period";

export const dynamic = "force-dynamic";

// Técnico (y cualquiera que tenga trabajos asignados): sus trabajos del día
// Paso 7.6f: si es encargada de un equipo de trabajo (limpieza), sale el atajo "Suministros" con las hojas pendientes
export default async function MyJobsPage() {
  const { supabase: sb, current, user, firstName } = await getSession();
  if (!current) redirect("/dashboard");
  // Paso 7.6g: si tiene herramientas (o le están pasando una), sale el atajo "Mis herramientas" con las que falta confirmar
  // Velocidad 4 (25 dic): todo en una sola tanda, y los trabajos y el reloj del día ya vienen con la pantalla
  // (antes abría vacía y los pedía después).
  const tz = safeTz(headers().get("x-vercel-ip-timezone")), day0 = dayKeyIn(tz)(new Date());
  const [tools, supplies, initial, pool] = await Promise.all([
    myToolsBadge(sb, current.id, user.id).catch(() => null),
    moduleOf(current.industry) === "cleaning" ? financeContext().then(({ supabase, today }) => leadSuppliesBadge(supabase, current.id, today)).catch(() => null) : Promise.resolve(null),
    loadMine(sb, current.id, user.id).catch(() => null),
    // Paso M.3c: en Pool, cada parada trae cómo entrar, el perro y lo que toca
    moduleOf(current.industry) === "pool" ? sb.rpc("pool_my_day", { p_company: current.id, p_from: tzMidnight(day0, tz).toISOString(), p_to: tzMidnight(addDaysIso(day0, 1), tz).toISOString() }).then((r) => (r.data as PoolDay | null) ?? { settings: null, stops: {} }) : Promise.resolve(null),
  ]);
  return <MyJobs companyId={current.id} userId={user.id} firstName={firstName} supplies={supplies} tools={tools} initial={initial} pool={pool} />;
}

// Lo mismo que pide MyJobs al abrir (60 días atrás y 45 adelante; los tiempos de hoy y los abiertos), con la sesión de la persona.
// El día es el del aparato (zona horaria de su conexión). Si algo falla: null y la pantalla lo pide como antes.
async function loadMine(sb: Awaited<ReturnType<typeof getSession>>["supabase"], companyId: string, userId: string): Promise<MyJobsInitial | null> {
  const tz = safeTz(headers().get("x-vercel-ip-timezone")), day = dayKeyIn(tz)(new Date());
  const [v, s, r] = await Promise.all([
    sb.rpc("tech_my_visits", { p_company: companyId, p_from: tzMidnight(addDaysIso(day, -60), tz).toISOString(), p_to: tzMidnight(addDaysIso(day, 45), tz).toISOString() }),
    sb.from("tech_time_entries").select("id, kind, started_at, ended_at, is_paid").eq("company_id", companyId).eq("user_id", userId)
      .or(`ended_at.is.null,started_at.gte.${tzMidnight(day, tz).toISOString()}`).order("started_at", { ascending: true }),
    sb.from("job_routes").select("miles, drive_min, start_point, end_point").eq("company_id", companyId).eq("user_id", userId).eq("day", day).maybeSingle(),
  ]);
  if (v.error || s.error) return null;
  return { visits: (v.data ?? []) as MyJobsInitial["visits"], times: (s.data ?? []) as MyJobsInitial["times"], day, route: r.error ? null : (r.data as MyJobsInitial["route"]) };
}

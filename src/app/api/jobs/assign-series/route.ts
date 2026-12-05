import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10h · "¿Las siguientes visitas también?": copia la gente (y el equipo) de una visita a las próximas visitas
// del mismo plan recurrente, y deja el plan con esa gente para las que todavía no se crean.
// Usa la sesión del usuario (los permisos de siempre): visit_set_collaborators / visit_set_crew.
// =====================================================================
export async function POST(req: Request) {
  const { supabase, current } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "NO_ACCESS" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const visitId = typeof b.visit === "string" ? b.visit : "";
  const users = Array.isArray(b.users) ? (b.users as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 30) : [];
  const lead = typeof b.lead === "string" && users.includes(b.lead) ? b.lead : users[0] ?? null;
  const crew = typeof b.crew === "string" ? b.crew : null;

  const { data: v } = await supabase.from("job_visits").select("id, starts_at, job_id, jobs!inner(plan_id, company_id)").eq("id", visitId).maybeSingle();
  const job = v ? (Array.isArray(v.jobs) ? v.jobs[0] : v.jobs) as { plan_id: string | null; company_id: string } : null;
  if (!v || !job || job.company_id !== current.id) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (!job.plan_id) return NextResponse.json({ updated: 0 });

  const { data: next } = await supabase.from("job_visits").select("id, job_id, jobs!inner(plan_id, cancelled_at)")
    .eq("company_id", current.id).eq("jobs.plan_id", job.plan_id).eq("status", "scheduled").gt("starts_at", v.starts_at ?? new Date().toISOString()).limit(200);
  let updated = 0;
  for (const x of (next ?? []) as unknown as { id: string; job_id: string; jobs: { cancelled_at: string | null } }[]) {
    if (x.jobs?.cancelled_at) continue;
    if (crew !== null || b.crew === null) await supabase.rpc("visit_set_crew", { p_job: x.job_id, p_visit: x.id, p_crew: crew }).then(() => null, () => null);
    const { error } = await supabase.rpc("visit_set_collaborators", { p_visit: x.id, p_users: users, p_lead: lead });
    if (!error) updated++;
  }
  // El plan recuerda a esta gente para las visitas que todavía no existen
  await supabase.from("maintenance_plans").update({ tech_ids: users, ...(b.crew !== undefined ? { crew_id: crew } : {}), updated_at: new Date().toISOString() })
    .eq("id", job.plan_id).eq("company_id", current.id);
  return NextResponse.json({ updated });
}

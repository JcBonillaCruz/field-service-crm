import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin, pushToCompany } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso M.0b · Alguien anotó cómo salió la inspección → campana y push a la oficina
export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = await request.json().catch(() => null) as { permitId?: string } | null;
  if (!b?.permitId || !/^[0-9a-f-]{36}$/i.test(b.permitId)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  // Con la sesión de la persona: la base decide si puede ver ese permiso, y solo cuenta el resultado ya guardado
  const { data } = await supabase.from("city_permits").select("id, company_id, job_id, status, number, result_note, result_at, jobs ( number, customer_name )").eq("id", b.permitId).maybeSingle();
  const p = data as unknown as { company_id: string; job_id: string | null; status: string; number: string | null; result_note: string | null; result_at: string | null; jobs: { number: string; customer_name: string } | null } | null;
  if (!p || p.company_id !== current.id || !p.job_id || !["passed", "failed"].includes(p.status) || !p.result_at || Date.now() - new Date(p.result_at).getTime() > 5 * 60000) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = admin();
  if (!db) return NextResponse.json({ ok: false });
  const ok = p.status === "passed", name = p.jobs?.customer_name || p.jobs?.number || "";
  const title = `${ok ? "✅ City inspection passed" : "❌ City inspection failed"} · ${name}`;
  const body = [p.number, p.result_note?.slice(0, 160), p.jobs?.number].filter(Boolean).join(" · ");
  const { data: office } = await db.from("company_members").select("user_id").eq("company_id", current.id).in("role", ["owner", "manager", "office"]).eq("is_active", true);
  const ids = (office ?? []).map((o) => o.user_id as string).filter((id) => id !== user.id);
  if (ids.length) await db.from("job_notices").insert(ids.map((user_id) => ({ company_id: current.id, user_id, job_id: p.job_id, kind: ok ? "finished" : "on_hold", title, body })));
  await pushToCompany(current.id, { title, body, url: `/dashboard/jobs/${p.job_id}#permits`, tag: `permit-${b.permitId}` });
  return NextResponse.json({ ok: true });
}

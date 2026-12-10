import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 10.8 · Lo que el aviso flotante del admin necesita: solicitudes de ayuda sin atender
export async function GET() {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { data, error } = await g.db.from("stripe_help_requests").select("id, company_id, name, phone, created_at").is("handled_at", null).order("created_at", { ascending: false }).limit(20);
  if (error) return NextResponse.json({ items: [] });
  const ids = Array.from(new Set((data ?? []).map((r) => r.company_id as string)));
  const { data: cos } = ids.length ? await g.db.from("companies").select("id, name").in("id", ids) : { data: [] };
  const name = new Map(((cos ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  return NextResponse.json({ items: (data ?? []).map((r) => ({ id: r.id, company_id: r.company_id, company: name.get(r.company_id as string) ?? "—", who: r.name, phone: r.phone, at: r.created_at })) });
}

import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 10.8 · Lo que la campanita del admin necesita: solicitudes de ayuda sin atender
export async function GET() {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const supQ = g.db.from("support_requests").select("id, number, kind, message, name, email, phone, updated_at, companies ( name )").eq("status", "open").order("updated_at", { ascending: false }).limit(100);
  const { data, error } = await g.db.from("stripe_help_requests").select("id, company_id, name, phone, created_at").is("handled_at", null).order("created_at", { ascending: false }).limit(20);
  if (error) return NextResponse.json({ items: [] });
  const ids = Array.from(new Set((data ?? []).map((r) => r.company_id as string)));
  const { data: cos } = ids.length ? await g.db.from("companies").select("id, name").in("id", ids) : { data: [] };
  const name = new Map(((cos ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  // Paso N.3: también los tickets e ideas sin contestar
  const { data: sup } = await supQ;
  const help = ((sup ?? []) as unknown as { id: string; number: number; kind: string; message: string; name: string | null; email: string; phone: string | null; updated_at: string; companies: { name: string } | null }[])
    .map((r) => ({ id: r.id, number: r.number, kind: r.kind, text: r.message.slice(0, 120), href: `/admin/support?id=${r.id}`, company: r.companies?.name ?? r.name ?? r.email, who: r.name, phone: r.phone, at: r.updated_at }));
  const stripe = (data ?? []).map((r) => ({ id: r.id, kind: "stripe", href: `/admin/companies/${r.company_id}?flash=help#stripe`, company: name.get(r.company_id as string) ?? "—", who: r.name, phone: r.phone, at: r.created_at }));
  return NextResponse.json({ items: [...stripe, ...help].sort((a, b) => String(b.at).localeCompare(String(a.at))) });
}

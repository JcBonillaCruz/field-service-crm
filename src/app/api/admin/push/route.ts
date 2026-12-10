import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { admin } from "@/lib/push";

export const dynamic = "force-dynamic";

// Paso 10.8 · Activar / quitar las alertas del panel de admin en este teléfono o computadora
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const db = admin();
  const b = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  if (!db || !b?.endpoint || !b.keys?.p256dh || !b.keys?.auth) return NextResponse.json({ error: "Bad subscription" }, { status: 400 });
  const { error } = await db.from("admin_push_subscriptions").upsert({ endpoint: b.endpoint, email: g.email, p256dh: b.keys.p256dh, auth: b.keys.auth, user_agent: req.headers.get("user-agent")?.slice(0, 200) ?? null });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const b = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (b?.endpoint) await admin()?.from("admin_push_subscriptions").delete().eq("endpoint", b.endpoint);
  return NextResponse.json({ ok: true });
}

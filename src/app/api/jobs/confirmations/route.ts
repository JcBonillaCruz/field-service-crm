import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { admin } from "@/lib/jobs-notify";
import { cnSettings, remindCompany } from "@/lib/customer-notices";
import { appOrigin } from "@/lib/team";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso 5.8b · Confirmaciones de clientes
//   (los números de los Dashboards los lee el navegador directo de la base)
//   POST → "Send reminders now": manda ya los recordatorios pendientes de la compañía (lo mismo que hace la tarea de cada mañana)
export async function POST(request: NextRequest) {
  const { current, user } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const db = admin();
  const cn = db ? await cnSettings(db, current.id) : null;
  if (!db || !cn) return NextResponse.json({ ok: false, reason: "needs_sql" });
  const { data: me } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const r = await remindCompany(db, current.id, cn.cn_reminder_days, appOrigin(request.nextUrl.origin), { id: user.id, name: (me?.full_name as string) || "Office" });
  return NextResponse.json({ ok: true, ...r, days: cn.cn_reminder_days });
}

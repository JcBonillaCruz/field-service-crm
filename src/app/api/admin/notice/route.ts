import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { Brand, emailShell, sendEmail, userEmails } from "@/lib/jobs-notify";
import { pushToUsers } from "@/lib/push";
import { appOrigin } from "@/lib/team";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso 6.26 · Mensajes del superusuario: aviso dentro de la app y/o correo, a una empresa o a un grupo
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { db, email } = g;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const title = String(b.title || "").trim().slice(0, 140);
  const body = String(b.body || "").trim().slice(0, 4000);
  const viaApp = Boolean(b.via_app), viaEmail = Boolean(b.via_email);
  const tone = ["info", "warning", "success"].includes(String(b.tone)) ? String(b.tone) : "info";
  if (!title || !body || (!viaApp && !viaEmail)) return NextResponse.json({ error: "Missing title, message or channel" }, { status: 400 });

  // A quién: una empresa (uuid) o un grupo: all / trial / paying / lifetime
  const target = String(b.company || "");
  const { data: rows } = await db.rpc("admin_companies");
  type R = { id: string; plan: string | null; is_demo: boolean | null };
  const all = (rows ?? []) as R[];
  const paid = ["monthly", "quarterly", "semiannual", "annual"];
  const ids: string[] = /^[0-9a-f-]{36}$/i.test(target) ? [target]
    : all.filter((r) => !r.is_demo && (target === "all"
      || (target === "trial" && (r.plan === "trial" || r.plan === "beta"))
      || (target === "paying" && paid.includes(r.plan || ""))
      || (target === "lifetime" && r.plan === "courtesy"))).map((r) => r.id);
  if (!ids.length) return NextResponse.json({ error: "No companies match" }, { status: 400 });

  const days = Number(b.days);
  const expires = days > 0 ? new Date(Date.now() + Math.min(90, days) * 86400000).toISOString() : null;
  const s = await platformSettings();
  const origin = appOrigin(`https://${req.headers.get("host")}`);
  const brand: Brand = { companyName: "BrightPro", logoUrl: `${origin}/logo-brightpro.png`, replyTo: s.summary_emails[0] ?? null, timezone: "America/Chicago" };
  let emailed = 0;

  for (const id of ids) {
    const { data: owners } = await db.from("company_members").select("user_id").eq("company_id", id).in("role", ["owner", "manager"]).eq("is_active", true);
    const uids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
    let sent = 0;
    if (viaEmail && uids.length) {
      const to = Array.from((await userEmails(db, uids)).values()).map((u) => u.email);
      const html = emailShell({ brand, heading: title, intro: body, rows: [], button: { label: "Open BrightPro", url: `${origin}/dashboard` }, footer: "BrightPro · Reply to this email if you have any questions." });
      if (await sendEmail({ brand, to, subject: title, html, text: `${title}\n\n${body}` })) { sent = to.length; emailed += to.length; }
    }
    await db.from("platform_notices").insert({ company_id: id, title, body, tone, via_app: viaApp, via_email: viaEmail, emailed: sent, expires_at: expires, created_by: email });
    if (viaApp && uids.length) await pushToUsers(id, uids, { title, body: body.slice(0, 160), url: "/dashboard", tag: `notice-${id}` }).catch(() => 0);
  }
  return NextResponse.json({ ok: true, companies: ids.length, emailed, message: ids.length === 1 ? "Sent" : `Sent to ${ids.length} companies` });
}

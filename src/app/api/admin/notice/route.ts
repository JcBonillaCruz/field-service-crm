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
  // Paso 6.27: tipo de mensaje, dónde sale, contador, botón con enlace y video
  const kind = ["notice", "soon", "offer", "update"].includes(String(b.kind)) ? String(b.kind) : "notice";
  const placement = ["top", "corner", "popup"].includes(String(b.placement)) ? String(b.placement) : "top";
  const tone = kind === "offer" ? "warning" : kind === "update" ? "success" : "info";
  const link = (v: unknown) => { const u = String(v || "").trim().slice(0, 500); return /^https:\/\/[^\s]+$/i.test(u) || /^\/[^\s]*$/.test(u) ? u : null; };
  const ctaUrl = link(b.cta_url), videoUrl = link(b.video_url);
  const ctaLabel = ctaUrl ? (String(b.cta_label || "").trim().slice(0, 40) || null) : null;
  if (!title || !body || (!viaApp && !viaEmail)) return NextResponse.json({ error: "Missing title, message or channel" }, { status: 400 });

  // A quién: una empresa (uuid) o un grupo: all / trial / paying / lifetime
  const target = String(b.company || "");
  const { data: rows } = await db.rpc("admin_companies");
  type R = { id: string; plan: string | null; is_demo: boolean | null; last_login: string | null; last_activity: string | null };
  const quiet = (r: R) => { const l = [r.last_activity, r.last_login].filter(Boolean).sort().pop(); return !l || Date.now() - new Date(l).getTime() >= 7 * 86400000; };
  const all = (rows ?? []) as R[];
  const paid = ["monthly", "quarterly", "semiannual", "annual"];
  const ids: string[] = /^[0-9a-f-]{36}$/i.test(target) ? [target]
    : all.filter((r) => !r.is_demo && (target === "all"
      || (target === "trial" && (r.plan === "trial" || r.plan === "beta"))
      || (target === "paying" && paid.includes(r.plan || ""))
      || (target === "lifetime" && r.plan === "courtesy")
      || (target === "quiet" && quiet(r)))).map((r) => r.id);
  if (!ids.length) return NextResponse.json({ error: "No companies match" }, { status: 400 });

  // Hasta cuándo se ve: N días o una fecha exacta (fin del día en Dallas). El contador cuenta hasta ahí.
  const until = String(b.until || "");
  const days = Number(b.days);
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(until) ? new Date(`${until}T23:59:00-06:00`).toISOString()
    : days > 0 ? new Date(Date.now() + Math.min(365, days) * 86400000).toISOString() : null;
  const countdown = Boolean(b.countdown) && Boolean(expires);
  const batch = crypto.randomUUID();
  const s = await platformSettings(db);
  const origin = appOrigin(`https://${req.headers.get("host")}`);
  const brand: Brand = { companyName: "BrightPro", logoUrl: `${origin}/logo-brightpro.png`, replyTo: s.summary_emails[0] ?? null, timezone: "America/Chicago" };
  let emailed = 0;

  for (const id of ids) {
    const { data: owners } = await db.from("company_members").select("user_id").eq("company_id", id).in("role", ["owner", "manager"]).eq("is_active", true);
    const uids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
    let sent = 0;
    if (viaEmail && uids.length) {
      const to = Array.from((await userEmails(db, uids)).values()).map((u) => u.email);
      const btn = ctaUrl ? { label: ctaLabel || "Learn more", url: ctaUrl.startsWith("/") ? `${origin}${ctaUrl}` : ctaUrl } : { label: "Open BrightPro", url: `${origin}/dashboard` };
      const html = emailShell({ brand, heading: title, intro: videoUrl ? `${body}\n\n▶ ${videoUrl}` : body, rows: [], button: btn, footer: "BrightPro · Reply to this email if you have any questions." });
      if (await sendEmail({ brand, to, subject: title, html, text: `${title}\n\n${body}` })) { sent = to.length; emailed += to.length; }
    }
    await db.from("platform_notices").insert({ company_id: id, title, body, tone, via_app: viaApp, via_email: viaEmail, emailed: sent, expires_at: expires, created_by: email,
      kind, placement, countdown, cta_label: ctaLabel, cta_url: ctaUrl, video_url: videoUrl, batch_id: batch });
    if (viaApp && uids.length) await pushToUsers(id, uids, { title, body: body.slice(0, 160), url: "/dashboard", tag: `notice-${id}` }).catch(() => 0);
  }
  return NextResponse.json({ ok: true, companies: ids.length, emailed, message: ids.length === 1 ? "Sent" : `Sent to ${ids.length} companies` });
}

// Paso 6.27 · Terminar un anuncio antes de tiempo (deja de verse en todas las empresas que lo recibieron)
export async function PATCH(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { id } = await req.json().catch(() => ({})) as { id?: string };
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad message" }, { status: 400 });
  const now = new Date().toISOString();
  const { error } = await g.db.from("platform_notices").update({ expires_at: now }).or(`batch_id.eq.${id},id.eq.${id}`);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

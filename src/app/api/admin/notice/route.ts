import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi, showsTestCompanies } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { announceEmail } from "@/lib/announce-email";
import { lookOf } from "@/lib/notice-look";
import { Brand, sendEmail, userEmails } from "@/lib/jobs-notify";
import { pushToUsers } from "@/lib/push";
import { appOrigin } from "@/lib/team";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso 6.26 · Mensajes del superusuario: aviso dentro de la app y/o correo, a una empresa o a un grupo
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { db, email, env } = g;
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

  const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const style = { bg_color: hex(b.bg_color), text_color: hex(b.text_color), accent_color: hex(b.accent_color),
    icon: typeof b.icon === "string" && /^[a-z]{2,20}$/.test(b.icon) ? b.icon : null,
    image_url: typeof b.image_url === "string" && /^https:\/\/[^\s]+\/storage\/v1\/object\/public\/platform-media\/[^\s]+$/.test(b.image_url) ? b.image_url : null,
    repeat_daily: Boolean(b.repeat_daily) };
  const s = await platformSettings(db);
  const origin = appOrigin(`https://${req.headers.get("host")}`);
  const brand: Brand = { companyName: "BrightPro", logoUrl: `${origin}/logo-brightpro.png`, replyTo: s.summary_emails[0] ?? null, timezone: "America/Chicago" };
  // El mismo correo que se ve en la vista previa del panel
  const lang = b.lang === "es" ? "es" : "en";
  const look = lookOf({ kind, ...style });
  const LABEL = { es: { notice: "AVISO", soon: "PRÓXIMAMENTE", offer: "OFERTA", update: "LO NUEVO" }, en: { notice: "NOTICE", soon: "COMING SOON", offer: "OFFER", update: "WHAT'S NEW" } } as const;
  const html = announceEmail({ origin, lang, label: LABEL[lang][kind as "notice"], title, body, bg: look.bg, ink: look.ink, accent: look.accent, accentInk: look.accentInk, image: style.image_url, video: videoUrl,
    cta: ctaUrl ? { label: ctaLabel || (lang === "es" ? "Ver más" : "Learn more"), url: ctaUrl.startsWith("/") ? `${origin}${ctaUrl}` : ctaUrl } : null });
  const text = [title, body, ctaUrl?.startsWith("/") ? `${origin}${ctaUrl}` : ctaUrl, videoUrl].filter(Boolean).join("\n\n");
  // Prueba: solo al correo de quien está en el panel; no se guarda ni sale en ninguna empresa
  if (b.test === true) return await sendEmail({ brand, to: [email], subject: `${lang === "es" ? "[Prueba]" : "[Test]"} ${title}`, html, text })
    ? NextResponse.json({ ok: true, to: email }) : NextResponse.json({ error: "mail" }, { status: 502 });

  // A quién: una empresa (uuid) o un grupo: all / trial / paying / lifetime
  const target = String(b.company || "");
  const { data: rows } = await db.rpc("admin_companies");
  type R = { id: string; plan: string | null; is_demo: boolean | null; last_login: string | null; last_activity: string | null };
  const quiet = (r: R) => { const l = [r.last_activity, r.last_login].filter(Boolean).sort().pop(); return !l || Date.now() - new Date(l).getTime() >= 7 * 86400000; };
  const all = (rows ?? []) as R[];
  const paid = ["monthly", "quarterly", "semiannual", "annual"];
  // Paso 10.4b: varias empresas elegidas a mano; en la beta los grupos incluyen las empresas de prueba
  const chosen = Array.isArray(b.companies) ? (b.companies as unknown[]).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x) && all.some((r) => r.id === x)) : [];
  const ids: string[] = target === "pick" ? chosen : /^[0-9a-f-]{36}$/i.test(target) ? [target]
    : all.filter((r) => (showsTestCompanies(env) || !r.is_demo) && (target === "all"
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
  let emailed = 0;

  for (const id of ids) {
    const { data: owners } = await db.from("company_members").select("user_id").eq("company_id", id).in("role", ["owner", "manager"]).eq("is_active", true);
    const uids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
    let sent = 0;
    if (viaEmail && uids.length) {
      const to = Array.from((await userEmails(db, uids)).values()).map((u) => u.email);
      if (await sendEmail({ brand, to, subject: title, html, text })) { sent = to.length; emailed += to.length; }
    }
    await db.from("platform_notices").insert({ company_id: id, title, body, tone, via_app: viaApp, via_email: viaEmail, emailed: sent, expires_at: expires, created_by: email,
      kind, placement, countdown, cta_label: ctaLabel, cta_url: ctaUrl, video_url: videoUrl, batch_id: batch, ...style });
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

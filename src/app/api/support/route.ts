import { NextResponse } from "next/server";
import { admin, pushToAdmins } from "@/lib/push";
import { getSession } from "@/lib/session";
import { originOf } from "@/lib/stripe";
import { clip, esc, supportInbox, supportMail } from "@/lib/support-mail";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 6.22 · Solicitud de ayuda desde el inicio de sesión (sin cuenta abierta).
// 1) Se guarda en support_requests (solo el servidor puede leer/escribir esa tabla).
// 2) Se manda un correo a soporte de BrightPro (SUPPORT_EMAIL; si no existe, info@brillaseolocal.com),
//    con "Responder" directo al correo de quien pidió ayuda.
// Límite: 5 solicitudes por hora desde la misma conexión, para que nadie lo use para mandar spam.
// =====================================================================
const TOPICS: Record<string, string> = {
  cantSignIn: "No puede iniciar sesión", stuckLoading: "Se queda cargando", forgotPw: "Olvidó su contraseña",
  noEmail: "No le llega el correo", other: "Otro",
  // Paso 10i: desde Inicio › Ayuda (con la sesión abierta)
  ticket: "Ticket de soporte", tutoring: "Pide una tutoría", payments: "Pagos en línea / Stripe",
  // Paso N.3: sugerencias para la app
  idea_new: "Idea: algo nuevo", idea_improve: "Idea: mejorar algo", idea_text: "Idea: corregir un texto",
};

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "bad" }, { status: 400 }); }
  let email = clip(b.email, 200), name = clip(b.name, 120);
  const phone = clip(b.phone, 40), message = clip(b.message, 4000);
  // Paso 10i: con la sesión abierta se usa el correo y la empresa de quien escribe
  let company = "", companyId: string | null = null, userId: string | null = null;
  if (b.from === "app") {
    const { current, user } = await getSession().catch(() => ({ current: null, user: null } as unknown as Awaited<ReturnType<typeof getSession>>));
    if (!user?.email) return NextResponse.json({ error: "auth" }, { status: 401 });
    email = user.email; name = user.fullName || "";
    company = current?.name ?? ""; companyId = current?.id ?? null; userId = user.id;
  }
  const topic = typeof b.topic === "string" && TOPICS[b.topic] ? b.topic : "other";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5) return NextResponse.json({ error: "bad" }, { status: 400 });
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const device = typeof b.device === "object" && b.device ? JSON.stringify(b.device).slice(0, 2000) : null;

  const kind = userId && b.kind === "idea" ? "idea" : "ticket";
  const db = admin();
  let id: string | null = null, no: number | null = null;
  if (db) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const recent = db.from("support_requests").select("id", { count: "exact", head: true }).gte("created_at", since);
    const { count } = await (userId ? recent.eq("user_id", userId) : recent.eq("ip", ip).is("user_id", null));
    if ((count ?? 0) >= (userId ? 10 : 5)) return NextResponse.json({ error: "rate" }, { status: 429 });
    const { data } = await db.from("support_requests").insert({ email, name: name || null, phone: phone || null, topic, message, device: device ? JSON.parse(device) : null, ip, kind, company_id: companyId, user_id: userId, page: clip(b.page, 200) || null, lang: b.lang === "en" ? "en" : b.lang === "es" ? "es" : null }).select("id, number").single();
    id = data?.id ?? null; no = data?.number ?? null;
  }

  const link = id ? `${originOf(req)}/admin/support?id=${id}` : "";
  let mailed = false;
  {
    const dev = device ? JSON.parse(device) as Record<string, unknown> : {};
    const rows: [string, string][] = [
      ["Problema", TOPICS[topic]], ...(company ? [["Empresa", company] as [string, string]] : []), ["Nombre", name || "—"], ["Correo", email], ["Teléfono", phone || "—"],
      ["Conexión", `${dev.online === false ? "sin internet" : "en línea"}${dev.net ? ` · ${String(dev.net)}` : ""}`],
      ["Pantalla", dev.w ? `${dev.w}×${dev.h}` : "—"], ["Navegador", String(dev.ua ?? "—")],
    ];
    const html = `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px">
      <h2 style="margin:0 0 4px;color:#0f766e">${kind === "idea" ? "Sugerencia para la app" : "Solicitud de ayuda"} · BrightPro</h2>
      <p style="margin:0 0 16px;color:#5b6b78">Alguien escribió ${b.from === "app" ? "desde la app" : "desde la pantalla de inicio de sesión"}.${id ? ` ${kind === "idea" ? "Idea" : "Ticket"} #${no}` : ""}</p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:6px 10px 6px 0;color:#5b6b78;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0">${esc(v)}</td></tr>`).join("")}</table>
      <p style="margin:18px 0 6px;color:#5b6b78">Mensaje</p>
      <div style="background:#f4f7f8;border-radius:10px;padding:12px 14px;white-space:pre-wrap;font-size:14px">${esc(message)}</div>
      <p style="margin:18px 0 0;color:#5b6b78;font-size:13px">Responde este correo para contestarle directo a ${esc(email)}${link ? `, o <a href="${link}" style="color:#0f766e;font-weight:bold">ábrelo en el panel</a>` : ""}.</p></div>`;
    mailed = await supportMail({ to: supportInbox(), replyTo: email, subject: `${no ? `#${no} · ` : ""}${kind === "idea" ? "" : "Ayuda: "}${TOPICS[topic]} — ${company || name || email}`, html, text: `${TOPICS[topic]}\n${name} <${email}> ${phone}\n\n${message}\n\n${link}` });
  }
  if (!id && !mailed) return NextResponse.json({ error: "send" }, { status: 500 });
  if (db && id) await db.from("support_requests").update({ emailed: mailed }).eq("id", id);
  if (id) await pushToAdmins({ title: `${kind === "idea" ? "💡" : "🎫"} #${no} ${company || name || email}`, body: message.slice(0, 140), url: `/admin/support?id=${id}`, tag: `sup-${id}` }).catch(() => 0);
  return NextResponse.json({ ok: true, number: no });
}

// Paso N.3 · "Mis solicitudes": solo lo que mandó la persona que tiene la sesión abierta
export async function GET() {
  const { user } = await getSession();
  const db = admin();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });
  const { data, error } = await db.from("support_requests").select("id, number, kind, topic, message, status, created_at, updated_at, support_messages ( id, from_admin, body, created_at )")
    .eq("user_id", user.id).order("updated_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ error: "server" }, { status: 500 });
  const items = (data ?? []).map(({ support_messages, ...r }) => ({ ...r, messages: ((support_messages ?? []) as { created_at: string }[]).sort((a, b) => a.created_at.localeCompare(b.created_at)) }));
  return NextResponse.json({ items });
}

import { NextResponse } from "next/server";
import { admin } from "@/lib/push";
import { getSession } from "@/lib/session";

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
};
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "bad" }, { status: 400 }); }
  let email = clip(b.email, 200), name = clip(b.name, 120);
  const phone = clip(b.phone, 40), message = clip(b.message, 4000);
  // Paso 10i: con la sesión abierta se usa el correo y la empresa de quien escribe
  let company = "";
  if (b.from === "app") {
    const { current, user } = await getSession().catch(() => ({ current: null, user: null } as unknown as Awaited<ReturnType<typeof getSession>>));
    if (user?.email) { email = email || user.email; name = name || user.fullName || ""; }
    company = current?.name ?? "";
  }
  const topic = typeof b.topic === "string" && TOPICS[b.topic] ? b.topic : "other";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5) return NextResponse.json({ error: "bad" }, { status: 400 });
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const device = typeof b.device === "object" && b.device ? JSON.stringify(b.device).slice(0, 2000) : null;

  const db = admin();
  let id: string | null = null;
  if (db) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("support_requests").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", since);
    if ((count ?? 0) >= 5) return NextResponse.json({ error: "rate" }, { status: 429 });
    const { data } = await db.from("support_requests").insert({ email, name: name || null, phone: phone || null, topic, message, device: device ? JSON.parse(device) : null, ip }).select("id").single();
    id = data?.id ?? null;
  }

  const key = process.env.RESEND_API_KEY, from = process.env.SALES_FROM_EMAIL;
  const to = process.env.SUPPORT_EMAIL || "info@brillaseolocal.com";
  let mailed = false;
  if (key && from) {
    const dev = device ? JSON.parse(device) as Record<string, unknown> : {};
    const rows: [string, string][] = [
      ["Problema", TOPICS[topic]], ...(company ? [["Empresa", company] as [string, string]] : []), ["Nombre", name || "—"], ["Correo", email], ["Teléfono", phone || "—"],
      ["Conexión", `${dev.online === false ? "sin internet" : "en línea"}${dev.net ? ` · ${String(dev.net)}` : ""}`],
      ["Pantalla", dev.w ? `${dev.w}×${dev.h}` : "—"], ["Navegador", String(dev.ua ?? "—")],
    ];
    const html = `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px">
      <h2 style="margin:0 0 4px;color:#0f766e">Solicitud de ayuda · BrightPro</h2>
      <p style="margin:0 0 16px;color:#5b6b78">Alguien pidió ayuda ${b.from === "app" ? "desde la app (Inicio › Ayuda)" : "desde la pantalla de inicio de sesión"}.${id ? ` Folio: ${esc(id.slice(0, 8))}` : ""}</p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:6px 10px 6px 0;color:#5b6b78;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0">${esc(v)}</td></tr>`).join("")}</table>
      <p style="margin:18px 0 6px;color:#5b6b78">Mensaje</p>
      <div style="background:#f4f7f8;border-radius:10px;padding:12px 14px;white-space:pre-wrap;font-size:14px">${esc(message)}</div>
      <p style="margin:18px 0 0;color:#5b6b78;font-size:13px">Responde este correo para contestarle directo a ${esc(email)}.</p></div>`;
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `BrightPro Support <${from}>`, to: [to], reply_to: email, subject: `Ayuda: ${TOPICS[topic]} — ${name || email}`, html, text: `${TOPICS[topic]}\n${name} <${email}> ${phone}\n\n${message}` }),
      });
      mailed = res.ok;
    } catch { mailed = false; }
  }
  if (!id && !mailed) return NextResponse.json({ error: "send" }, { status: 500 });
  if (db && id) await db.from("support_requests").update({ emailed: mailed }).eq("id", id);
  return NextResponse.json({ ok: true });
}

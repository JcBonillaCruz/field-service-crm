import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { getLocale } from "next-intl/server";
import { admin } from "@/lib/push";
import { appOrigin } from "@/lib/team";
import { sendEmail } from "@/lib/jobs-notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =====================================================================
// 2 ene 2027 · Crear cuenta: el correo de confirmación lo manda BrightPro (igual en beta y en producción).
// Antes lo mandaba Supabase y el enlace solo abría la cuenta en el MISMO navegador donde se registró; en otro navegador,
// en incógnito o si el correo revisaba el enlace primero, salía "ese enlace ya se usó o venció".
// Ahora el enlace lleva a /auth/confirm: sirve en cualquier navegador o celular y entra directo a crear la compañía.
// Si aquí falta algo (llave, correo o la tabla), responde fallback y la pantalla usa el registro de antes.
// =====================================================================
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const hash = (s: string) => createHash("sha256").update(`bp-signup:${s}`).digest("hex");
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return no("bad"); }
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200), password = String(b.password ?? ""), name = String(b.name ?? "").trim().slice(0, 120);
  const nx = String(b.next ?? ""), next = nx.startsWith("/") && !nx.startsWith("//") ? nx.slice(0, 300) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) return no("bad");
  if (password.length < 8 || password.length > 72) return no("weak");

  const db = admin();
  if (!db || !process.env.RESEND_API_KEY || !process.env.SALES_FROM_EMAIL) return no("fallback", 503);

  // Límite: 5 correos por hora al mismo correo y 10 desde la misma conexión
  const ip = hash((req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown"), mail = hash(email);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const [a, c] = await Promise.all([
    db.from("signup_attempts").select("id", { count: "exact", head: true }).eq("ip_hash", ip).gte("created_at", since),
    db.from("signup_attempts").select("id", { count: "exact", head: true }).eq("email_hash", mail).gte("created_at", since),
  ]);
  if (a.error || c.error) return no("fallback", 503);
  if ((a.count ?? 0) >= 10 || (c.count ?? 0) >= 5) return no("rate", 429);
  const { error: logErr } = await db.from("signup_attempts").insert({ ip_hash: ip, email_hash: mail });
  if (logErr) return no("fallback", 503);

  const { data, error } = await db.auth.admin.generateLink({ type: "signup", email, password, options: { data: { full_name: name } } });
  const token = data?.properties?.hashed_token;
  if (error || !token || !data.user) {
    const m = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
    if (/exists|already/.test(m)) return no("exists", 409);
    if (/password/.test(m)) return no("weak");
    console.error("signup:", error?.message);
    return no("fail", 500);
  }
  // Se registró antes y nunca confirmó: vale la contraseña que acaba de escribir
  if (Date.now() - new Date(data.user.created_at).getTime() > 20_000) {
    const { error: pErr } = await db.auth.admin.updateUserById(data.user.id, { password, user_metadata: { full_name: name } });
    if (pErr) return no(/password/i.test(pErr.message) ? "weak" : "fail", 400);
  }

  const es = (await getLocale()) === "es", here = new URL(req.url);
  const origin = /(^|\.)brightproapp\.com$/.test(here.hostname) ? `https://${here.hostname}` : appOrigin(here.origin); // beta manda a beta; producción, a producción
  const url = `${origin}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=signup${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  const T = es
    ? { subject: "Confirma tu correo para entrar a BrightPro", hi: `Hola, ${name}`, body: "Gracias por registrarte. Toca el botón para confirmar tu correo y empezar.", btn: "Confirmar mi correo", alt: "Si el botón no abre, copia este enlace en tu navegador:", foot: "Si tú no creaste esta cuenta, ignora este correo." }
    : { subject: "Confirm your email to start using BrightPro", hi: `Hi, ${name}`, body: "Thanks for signing up. Tap the button to confirm your email and get started.", btn: "Confirm my email", alt: "If the button doesn't open, copy this link into your browser:", foot: "If you didn't create this account, ignore this email." };
  const html = `<!doctype html><html lang="${es ? "es" : "en"}"><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;background:#ffffff;border-radius:16px;border:1px solid #e2e8ee">
<tr><td align="center" style="padding:34px 32px 6px"><img src="${origin}/logo-brightpro.png" alt="BrightPro" width="160" style="display:block;width:160px;height:auto;border:0"></td></tr>
<tr><td align="center" style="padding:20px 32px 0"><p style="margin:0;font-size:23px;line-height:1.3;font-weight:700;color:#0b1f3a">${esc(T.hi)}</p>
<p style="margin:10px 0 0;font-size:16px;line-height:1.55;color:#475569">${T.body}</p></td></tr>
<tr><td align="center" style="padding:26px 32px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" bgcolor="#0f766e" style="background:#0f766e;border-radius:10px;padding:15px 34px"><a href="${esc(url)}" style="color:#ffffff;font-size:16px;line-height:20px;font-weight:bold;text-decoration:none;display:inline-block">${T.btn}</a></td></tr></table></td></tr>
<tr><td style="padding:0 32px 24px;font-size:13px;line-height:1.5;color:#64748b">${T.alt}<br><a href="${esc(url)}" style="color:#0f766e;word-break:break-all">${esc(url)}</a></td></tr>
<tr><td align="center" style="padding:16px 32px 22px;border-top:1px solid #eef2f5;font-size:12.5px;color:#64748b">${T.foot}</td></tr>
</table></td></tr></table></body></html>`;
  const sent = await sendEmail({ brand: { companyName: "BrightPro", logoUrl: null, replyTo: null, timezone: "America/Chicago" }, to: [email], subject: T.subject, html, text: `${T.hi}\n\n${T.body}\n\n${url}\n\n${T.foot}` });
  return sent ? NextResponse.json({ ok: true }) : no("fail", 502);
}

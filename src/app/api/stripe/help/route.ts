import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin, pushToAdmins } from "@/lib/push";
import { originOf } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.6c · "Pedir ayuda para conectar" (Ajustes → Pagos en línea)
// Guarda la solicitud y manda un correo a soporte de BrightPro con el estado de Stripe
// y el enlace directo a la ficha de la compañía en /admin. Máximo 3 por día por compañía.
// =====================================================================
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const TIMES: Record<string, string> = { morning: "En la mañana", afternoon: "En la tarde", evening: "En la noche", any: "A cualquier hora" };

export async function POST(req: Request) {
  const { user, current } = await getSession();
  if (!current || !user) return NextResponse.json({ error: "auth" }, { status: 401 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const phone = clip(b.phone, 40), note = clip(b.note, 1000);
  const best = typeof b.best_time === "string" && TIMES[b.best_time] ? b.best_time : "any";
  if (phone.replace(/\D/g, "").length < 7) return NextResponse.json({ error: "phone" }, { status: 400 });

  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await db.from("stripe_help_requests").select("id", { count: "exact", head: true }).eq("company_id", current.id).gte("created_at", since);
  if ((count ?? 0) >= 3) return NextResponse.json({ error: "rate" }, { status: 429 });

  const name = user.fullName || user.email || "";
  const { data: row, error } = await db.from("stripe_help_requests").insert({ company_id: current.id, user_id: user.id, name, email: user.email, phone, best_time: best, note: note || null }).select("id, created_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Correo a soporte (SUPPORT_EMAIL; si no existe, info@brillaseolocal.com)
  const key = process.env.RESEND_API_KEY, from = process.env.SALES_FROM_EMAIL;
  if (key && from) {
    const { data: acct } = await db.from("stripe_accounts").select("status, charges_enabled, due_count").eq("company_id", current.id).maybeSingle();
    const state = !acct ? "Sin empezar (no ha creado su cuenta de Stripe)" : acct.charges_enabled ? "Ya cobra con tarjeta" : acct.due_count > 0 ? `Empezó, a Stripe le faltan ${acct.due_count} datos` : "Envió todo, Stripe está revisando";
    const link = `${originOf(req)}/admin/companies/${current.id}#stripe`;
    const rows: [string, string][] = [["Empresa", current.name], ["Quién pide", name], ["Correo", user.email ?? "—"], ["Teléfono", phone], ["Mejor hora", TIMES[best]], ["Estado en Stripe", state]];
    const html = `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px">
      <h2 style="margin:0 0 4px;color:#0f766e">Pidió ayuda para conectar Stripe</h2>
      <p style="margin:0 0 16px;color:#5b6b78">${esc(current.name)} quiere que le ayudes a activar los pagos con tarjeta.</p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:6px 10px 6px 0;color:#5b6b78;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0">${esc(v)}</td></tr>`).join("")}</table>
      ${note ? `<p style="margin:18px 0 6px;color:#5b6b78">Nota</p><div style="background:#f4f7f8;border-radius:10px;padding:12px 14px;white-space:pre-wrap;font-size:14px">${esc(note)}</div>` : ""}
      <p style="margin:22px 0 0"><a href="${link}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:10px">Abrir en el panel de admin</a></p></div>`;
    await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `BrightPro Support <${from}>`, to: [process.env.SUPPORT_EMAIL || "info@brillaseolocal.com"], reply_to: user.email || undefined,
        subject: `Ayuda con Stripe — ${current.name}`, html, text: `${current.name} pidió ayuda para conectar Stripe.\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}${note ? `\nNota: ${note}` : ""}\n${link}` }),
    }).catch(() => null);
  }
  await pushToAdmins({ title: `🔔 ${current.name} pidió ayuda con Stripe`, body: `${name} · ${phone} · ${TIMES[best]}`, url: `/admin/companies/${current.id}#stripe`, tag: `help-${row.id}` }).catch(() => 0);
  return NextResponse.json({ ok: true, at: row.created_at });
}

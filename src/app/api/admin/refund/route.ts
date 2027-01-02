import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { refundInfo, refundPayment } from "@/lib/bp-refund";
import { esc, supportInbox, supportMail } from "@/lib/support-mail";

export const dynamic = "force-dynamic";

// Paso N.4 · Reembolso de un pago del plan: GET ?id= (cuánto se puede devolver) · POST { id, amount, end, note }
const okId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const fail = (e: unknown) => { const m = (e as Error).message; console.error("[admin/refund]", m); return NextResponse.json({ error: m }, { status: 400 }); };

export async function GET(req: Request) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const id = new URL(req.url).searchParams.get("id");
  if (g.env !== "prod") return NextResponse.json({ error: "env" }, { status: 400 }); // viendo la otra base: las llaves de Stripe no son las de esos pagos
  if (!okId(id)) return NextResponse.json({ error: "bad" }, { status: 400 });
  try { return NextResponse.json(await refundInfo(g.db, id)); } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  if (g.env !== "prod") return NextResponse.json({ error: "env" }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!okId(b.id)) return NextResponse.json({ error: "bad" }, { status: 400 });
  let r: Awaited<ReturnType<typeof refundPayment>>;
  try { r = await refundPayment(g.db, { id: b.id, amount: Number(b.amount), end: b.end === true, note: String(b.note ?? "").trim().slice(0, 300), by: g.email }); } catch (e) { return fail(e); }

  // Aviso al dueño, en su idioma
  const { data } = await g.db.rpc("admin_companies", { p_company: r.companyId });
  const c = ((data ?? []) as { name: string; owner_email: string | null; owner_language: string | null }[])[0];
  let mailed = false;
  if (c?.owner_email) {
    const es = c.owner_language !== "en", a = `$${r.amount.toFixed(2)}`;
    const w = es
      ? { s: `Te devolvimos ${a} de BrightPro`, p: [`Devolvimos ${a} del plan de ${c.name}.`, ...(r.card ? ["El dinero regresa a la misma tarjeta. El banco puede tardar de 5 a 10 días hábiles en mostrarlo."] : []), ...(b.end === true ? ["Tu plan quedó cancelado y no se te volverá a cobrar. Puedes entrar para ver y descargar tu información."] : [])] }
      : { s: `We refunded you ${a} from BrightPro`, p: [`We refunded ${a} of the plan for ${c.name}.`, ...(r.card ? ["The money goes back to the same card. Your bank may take 5 to 10 business days to show it."] : []), ...(b.end === true ? ["Your plan is canceled and you won't be charged again. You can still sign in to view and download your information."] : [])] };
    mailed = await supportMail({ to: c.owner_email, replyTo: supportInbox(), subject: w.s, text: w.p.join("\n\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px;font-size:15px;line-height:1.55"><h2 style="margin:0 0 12px">${esc(w.s)}</h2>${w.p.map((x) => `<p style="margin:0 0 12px">${esc(x)}</p>`).join("")}</div>` });
  }
  return NextResponse.json({ ok: true, pending: r.pending, warn: r.warn, mailed });
}

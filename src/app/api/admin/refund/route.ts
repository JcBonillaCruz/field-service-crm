import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { refundInfo, refundPayment, type AccountAfter } from "@/lib/bp-refund";
import { esc, supportInbox, supportMail } from "@/lib/support-mail";

export const dynamic = "force-dynamic";

// Paso N.4 · Reembolso de un pago del plan: GET ?id= (cuánto se puede devolver) · POST { id, amount, account: end|back|keep, note }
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
  const account: AccountAfter = b.account === "end" || b.account === "back" ? b.account : "keep";
  const { data: pay } = await g.db.from("billing_payments").select("company_id").eq("id", b.id).maybeSingle();
  const { data } = await g.db.rpc("admin_companies", { p_company: (pay as { company_id: string } | null)?.company_id ?? b.id });
  const c = ((data ?? []) as { name: string; owner_email: string | null; owner_language: string | null }[])[0];
  const es = c?.owner_language !== "en";
  let r: Awaited<ReturnType<typeof refundPayment>>;
  try { r = await refundPayment(g.db, { id: b.id, amount: Number(b.amount), account, lang: es ? "es" : "en", note: String(b.note ?? "").trim().slice(0, 300), by: g.email }); } catch (e) { return fail(e); }

  // Aviso al dueño, en su idioma (si algo de la cuenta falló no se le promete nada: solo se le dice lo del dinero)
  let mailed = false;
  if (c?.owner_email && (r.amount > 0 || !r.warn)) {
    const usd = (n: number) => `$${n.toFixed(2)}`, a = usd(r.amount), ended = account === "end" && !r.warn;
    const day = (iso: string) => new Date(iso).toLocaleDateString(es ? "es-US" : "en-US", { timeZone: "America/Chicago", day: "numeric", month: "long", year: "numeric" });
    const plan = r.prev ? (es ? { monthly: "mensual", quarterly: "de 3 meses", semiannual: "de 6 meses", annual: "anual" } : { monthly: "monthly", quarterly: "3-month", semiannual: "6-month", annual: "annual" })[r.prev.plan] : "";
    const w = es
      ? { s: r.amount > 0 ? `Te devolvimos ${a} de BrightPro` : "Cambió tu plan de BrightPro", p: [...(r.amount > 0 ? [`Devolvimos ${a} del plan de ${c.name}.`] : []), ...(r.card && r.amount > 0 ? ["El dinero regresa a la misma tarjeta. El banco puede tardar de 5 a 10 días hábiles en mostrarlo."] : []), ...(ended ? ["Tu plan quedó cancelado y no se te volverá a cobrar. Puedes entrar para ver y descargar tu información."] : []), ...(r.prev ? [`${c.name} vuelve a su plan ${plan}, que ya está pagado. El próximo cobro es de ${usd(r.prev.price)} el ${day(r.prev.next)}.`] : [])] }
      : { s: r.amount > 0 ? `We refunded you ${a} from BrightPro` : "Your BrightPro plan changed", p: [...(r.amount > 0 ? [`We refunded ${a} of the plan for ${c.name}.`] : []), ...(r.card && r.amount > 0 ? ["The money goes back to the same card. Your bank may take 5 to 10 business days to show it."] : []), ...(ended ? ["Your plan is canceled and you won't be charged again. You can still sign in to view and download your information."] : []), ...(r.prev ? [`${c.name} is back on its ${plan} plan, which is already paid. The next charge is ${usd(r.prev.price)} on ${day(r.prev.next)}.`] : [])] };
    mailed = await supportMail({ to: c.owner_email, replyTo: supportInbox(), subject: w.s, text: w.p.join("\n\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px;font-size:15px;line-height:1.55"><h2 style="margin:0 0 12px">${esc(w.s)}</h2>${w.p.map((x) => `<p style="margin:0 0 12px">${esc(x)}</p>`).join("")}</div>` });
  }
  return NextResponse.json({ ok: true, pending: r.pending, warn: r.warn, mailed });
}

import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { originOf, stripeReady } from "@/lib/stripe";
import { syncAccount } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";

// Paso 10.1 · El dueño regresa del registro de Stripe: se lee el estado de su cuenta y vuelve a Ajustes → Pagos en línea
export async function GET(req: Request) {
  const back = new URL("/dashboard/settings/payments?back=1", originOf(req));
  if (!stripeReady()) return NextResponse.redirect(back);
  const { current } = await getSession();
  const db = admin();
  if (current && db) {
    const { data: row } = await db.from("stripe_accounts").select("account_id").eq("company_id", current.id).maybeSingle();
    if (row) await syncAccount(db, row.account_id).catch(() => null);
  }
  return NextResponse.redirect(back);
}

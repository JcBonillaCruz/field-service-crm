import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { feePercent, stripeLive, stripeReady } from "@/lib/stripe";
import { backfillFees, syncAccount } from "@/lib/stripe-sync";
import OnlinePayments, { type PayAccount } from "@/components/settings/OnlinePayments";

export const dynamic = "force-dynamic";

// Paso 10.1 · Ajustes → Pagos en línea (Stripe Connect)
export default async function PaymentsSettingsPage({ searchParams }: { searchParams?: { back?: string; error?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!stripeReady()) redirect("/dashboard/settings"); // sin llave en el servidor la opción no existe
  let { data: acct } = await supabase.from("stripe_accounts")
    .select("account_id, status, charges_enabled, payouts_enabled, details_submitted, ach_ready, due_count, accept_ach, allow_partial, card_pct, offline_note, updated_at")
    .eq("company_id", current.id).maybeSingle();
  // Si sigue pendiente, se vuelve a preguntar a Stripe (por si ya terminó y el aviso no ha llegado)
  if (acct && acct.status !== "active") {
    const db = admin();
    if (db) {
      const state = await syncAccount(db, acct.account_id as string).catch(() => null);
      if (state) acct = { ...acct, ...state };
    }
  }
  // Paso 10g: tarifas de Stripe que faltaron anotar en Gastos
  if (acct?.status === "active") { const db = admin(); if (db) await backfillFees(db, current.id).catch(() => null); }
  const { data: recent } = await supabase.from("stripe_payments").select("amount, refunded, status, created_at")
    .eq("company_id", current.id).gte("created_at", new Date(Date.now() - 30 * 864e5).toISOString()).limit(500);
  const ok = (recent ?? []).filter((r) => r.status === "succeeded" || r.status === "partially_refunded");
  const month = { count: ok.length, total: ok.reduce((s, r) => s + Number(r.amount) - Number(r.refunded), 0) };
  // Paso 10.6c: ¿ya pidió ayuda para conectar (sin atender, últimos 7 días)?
  const hdb = admin();
  const { data: help } = hdb && acct?.status !== "active"
    ? await hdb.from("stripe_help_requests").select("created_at").eq("company_id", current.id).is("handled_at", null).gte("created_at", new Date(Date.now() - 7 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(1)
    : { data: null };
  return (
    <OnlinePayments helpAt={(help?.[0]?.created_at as string | undefined) ?? null} role={current.role} account={(acct as PayAccount | null) ?? null} feePct={feePercent()} test={!stripeLive()} month={month}
      back={Boolean(searchParams?.back)} failed={Boolean(searchParams?.error)} />
  );
}

import { getTranslations } from "next-intl/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { stripeReady } from "@/lib/stripe";
import { listInvoices } from "@/lib/bp-billing";
import HistoryTable, { type HistRow } from "@/components/billing/HistoryTable";

export const dynamic = "force-dynamic";

// Paso 10.4b · Facturación › Historial de pago: facturas de Stripe (con PDF) + pagos por Zelle, efectivo o cheque que anotó BrightPro
export default async function BillingHistory() {
  const { current } = await getSession();
  const t = await getTranslations("billingPage");
  const db = admin();
  if (!current || !db) return null;
  const [stripeRows, { data: manual }] = await Promise.all([
    stripeReady() ? listInvoices(db, current.id).catch(() => []) : Promise.resolve([]),
    db.from("billing_payments").select("id, amount, plan, method, paid_on, created_at, stripe_invoice_id").eq("company_id", current.id).order("created_at", { ascending: false }).limit(200),
  ]);
  const rows: HistRow[] = [
    ...stripeRows.map((r) => ({ ...r, what: r.what || t("planCharge") })),
    ...((manual ?? []) as { id: string; amount: number; plan: string | null; method: string | null; paid_on: string; stripe_invoice_id: string | null }[])
      .filter((p) => !p.stripe_invoice_id)
      .map((p) => ({ id: p.id, number: `BP-${p.paid_on.replace(/-/g, "").slice(2)}`, what: `${t("paidBy", { m: p.method || "—" })}`, status: "paid", date: `${p.paid_on}T18:00:00Z`, amount: Number(p.amount || 0), pdf: null, url: null })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <div><h1 className="text-[21px] font-extrabold text-[#0b1f3a]">{t("nav.history")}</h1><p className="mt-1 text-[14px] text-[#5b6675]">{t("historySub")}</p></div>
      <HistoryTable rows={rows} />
      <p className="text-[13px] text-[#5b6675]">{t("retryNote")}</p>
    </>
  );
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { PAID_PLANS, PlanId } from "@/lib/billing";
import { platformSettings } from "@/lib/platform";
import { autoPayFor, founderLeft, quoteFor, type PaidPlan } from "@/lib/bp-billing";
import type { PickerData } from "@/components/billing/PlanPicker";

// Paso 10.4b · Datos del apartado Facturación y del selector de plan (servidor)
export type BillRow = { plan: PlanId; access_until: string; extra_users: number; gift_users: number; custom_monthly: number | null; promo_note: string | null;
  billing_name: string | null; billing_address: string | null; stripe_customer_id: string | null };

export async function billingRow(db: SupabaseClient, companyId: string) {
  const { data, error } = await db.from("company_billing")
    .select("plan, access_until, extra_users, gift_users, custom_monthly, promo_note, billing_name, billing_address, stripe_customer_id").eq("company_id", companyId).maybeSingle();
  return error ? null : (data as BillRow | null);
}

export async function pickerFor(db: SupabaseClient, companyId: string): Promise<PickerData> {
  const s = await platformSettings(db);
  const [row, auto, left] = await Promise.all([billingRow(db, companyId), autoPayFor(db, companyId), founderLeft(db, s)]);
  const qs = await Promise.all(PAID_PLANS.map((p) => quoteFor(db, companyId, p, s)));
  const quotes = Object.fromEntries(qs.map((q) => [q.plan, { base: q.base, months: q.months }])) as PickerData["quotes"];
  const until = row ? new Date(row.access_until).getTime() : 0;
  const first = until - 86400000 - Date.now() > 3 * 86400000 ? new Date(until - 86400000).toISOString() : null;
  return {
    quotes, monthlyRef: s.prices.monthly, included: s.included_users ?? 5, extraUserMonthly: s.extra_user_price ?? 5, extraUsers: row?.extra_users ?? 0,
    extraCompany: qs[0].extraCompany, custom: qs[0].custom,
    founder: s.founder_price && left > 0 && !auto ? { price: s.founder_price, left } : null,
    firstCharge: first, current: auto && auto.plan ? (auto.plan as PaidPlan) : null, mode: auto ? "change" : "new",
  };
}

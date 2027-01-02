import type { SupabaseClient } from "@supabase/supabase-js";
import { PAID_PLANS, PlanId, accessOf, type Billing } from "@/lib/billing";
import { platformSettings } from "@/lib/platform";
import { autoPayFor, founderLeft, mainPayer, quoteFor, wouldRise, type PaidPlan } from "@/lib/bp-billing";
import type { PickerData } from "@/components/billing/PlanPicker";

// Paso 10.4b · Datos del apartado Facturación y del selector de plan (servidor)
export type BillRow = { plan: PlanId; access_until: string; extra_users: number; gift_users: number; custom_monthly: number | null; promo_note: string | null;
  billing_name: string | null; billing_address: string | null; stripe_customer_id: string | null; created_at: string };

export async function billingRow(db: SupabaseClient, companyId: string) {
  const { data, error } = await db.from("company_billing")
    .select("plan, access_until, extra_users, gift_users, custom_monthly, promo_note, billing_name, billing_address, stripe_customer_id, created_at").eq("company_id", companyId).maybeSingle();
  return error ? null : (data as BillRow | null);
}

// owned = compañías de las que esta persona es dueña: solo así se le ofrece usar la tarjeta de la principal
export async function pickerFor(db: SupabaseClient, companyId: string, owned: string[] = []): Promise<PickerData> {
  const s = await platformSettings(db);
  const [row, auto, left] = await Promise.all([billingRow(db, companyId), autoPayFor(db, companyId), founderLeft(db, s)]);
  const qs = await Promise.all(PAID_PLANS.map((p) => quoteFor(db, companyId, p, s)));
  const main = !auto && qs[0].extraCompany && owned.includes(companyId) ? await mainPayer(db, companyId) : null;
  const quotes = Object.fromEntries(qs.map((q) => [q.plan, { base: q.base, months: q.months }])) as PickerData["quotes"];
  const until = row ? new Date(row.access_until).getTime() : 0;
  const first = until - 86400000 - Date.now() > 3 * 86400000 ? new Date(until - 86400000).toISOString() : null;
  return {
    quotes, monthlyRef: s.prices.monthly, included: s.included_users ?? 5, extraUserMonthly: s.extra_user_price ?? 5, extraUsers: row?.extra_users ?? 0,
    extraCompany: qs[0].extraCompany, custom: qs[0].custom,
    founder: s.founder_price && left > 0 && !auto ? { price: s.founder_price, left } : null,
    firstCharge: first, current: auto && auto.plan ? (auto.plan as PaidPlan) : null, mode: auto ? "change" : "new",
    companyId, rises: auto && !auto.cancelAtEnd ? await wouldRise(db, companyId).catch(() => null) : null, main: main && owned.includes(main.id) ? { id: main.id, name: main.name, brand: main.brand, last4: main.last4 } : null,
  };
}

// Paso N.7 · "Tus compañías": todas las del dueño en una sola lista, con su plan, su próximo cobro y su botón
export type OwnedRow = { id: string; name: string; state: string; unpaid: boolean; until: string | null; plan: PaidPlan | null; total: number; monthly: number; next: string | null; cancelAtEnd: boolean; failed: boolean; brand: string | null; last4: string | null; main: boolean; users: number; maxUsers: number; picker: PickerData | null };
export async function ownedCompanies(db: SupabaseClient, list: { id: string; name: string }[]): Promise<OwnedRow[]> {
  const s = await platformSettings(db), ids = list.map((c) => c.id);
  const rows = await Promise.all(list.map(async (c) => {
    const [row, auto, { data: x }, { count }] = await Promise.all([billingRow(db, c.id), autoPayFor(db, c.id), db.from("company_billing").select("extra_company").eq("company_id", c.id).maybeSingle(),
      db.from("company_members").select("user_id", { count: "exact", head: true }).eq("company_id", c.id).eq("is_active", true)]);
    if (!row) return null;
    const a = accessOf({ company_id: c.id, plan: row.plan, access_until: row.access_until, suspended: false, suspended_reason: null, founder: false, notes: null, created_at: row.created_at } as Billing);
    const free = row.plan === "courtesy", plan = (auto?.plan ?? null) as PaidPlan | null;
    const q = free ? null : await quoteFor(db, c.id, plan ?? "monthly", s);
    return { id: c.id, name: c.name, state: a.state, unpaid: Boolean(a.unpaid && !auto), until: a.until ?? null, plan, total: q?.total ?? 0, monthly: auto && !auto.cancelAtEnd && q ? q.total / q.months : 0, next: auto && !auto.cancelAtEnd ? auto.next : null, cancelAtEnd: Boolean(auto?.cancelAtEnd),
      failed: Boolean(auto && (auto.error || auto.status === "past_due")), brand: auto?.brand ?? null, last4: auto?.last4 ?? null, main: Boolean(auto) && !(x as { extra_company?: boolean } | null)?.extra_company,
      users: count ?? 0, maxUsers: free ? 0 : (s.included_users ?? 5) + (row.extra_users ?? 0) + (row.gift_users ?? 0), picker: free ? null : await pickerFor(db, c.id, ids) } as OwnedRow;
  }));
  return rows.filter((r): r is OwnedRow => Boolean(r)).sort((a, b) => Number(b.main) - Number(a.main));
}

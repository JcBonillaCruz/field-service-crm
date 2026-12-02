import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const p = (b.prices ?? {}) as Record<string, unknown>;
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  const row = {
    trial_days: Math.min(365, Math.round(n(b.trial_days, 14))),
    prices: { monthly: n(p.monthly, 39), quarterly: n(p.quarterly, 105), semiannual: n(p.semiannual, 199), annual: n(p.annual, 349) },
    pay_phone: String(b.pay_phone || "").slice(0, 40),
    pay_methods: String(b.pay_methods || "").slice(0, 200),
    maintenance: Boolean(b.maintenance),
    maintenance_msg: b.maintenance_msg ? String(b.maintenance_msg).slice(0, 500) : null,
    summary_emails: Array.isArray(b.summary_emails) ? (b.summary_emails as unknown[]).map(String).filter((e) => /^[^@\s]+@[^@\s]+$/.test(e)).slice(0, 5) : [],
  };
  const { error } = await g.db.from("platform_settings").update(row).eq("id", 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

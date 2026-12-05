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
  // Paso 11.4: topes del escáner de recibos (si el SQL aún no está, se guarda lo demás)
  const scan = { scan_enabled: b.scan_enabled !== false, scan_monthly_cap: Math.min(100000, Math.round(n(b.scan_monthly_cap, 950))), scan_company_cap: Math.min(100000, Math.round(n(b.scan_company_cap, 100))) };
  let { error } = await g.db.from("platform_settings").update({ ...row, ...scan }).eq("id", 1);
  if (error && /scan_/i.test(error.message)) ({ error } = await g.db.from("platform_settings").update(row).eq("id", 1));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// Paso 11.4 · Uso del escáner este mes (solo el super admin lo ve)
export async function GET() {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const month = new Date().toLocaleString("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit" }).slice(0, 7);
  const { data, error } = await g.db.from("receipt_scan_usage").select("company_id, scans").eq("month", month).order("scans", { ascending: false }).limit(200);
  const rows = (error ? [] : data ?? []) as { company_id: string; scans: number }[];
  const ids = rows.slice(0, 8).map((r) => r.company_id);
  const { data: cs } = ids.length ? await g.db.from("companies").select("id, name").in("id", ids) : { data: [] };
  const name = new Map(((cs ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  return NextResponse.json({
    month, total: rows.reduce((a, r) => a + r.scans, 0), key: Boolean(process.env.GOOGLE_VISION_API_KEY?.trim()),
    top: rows.slice(0, 8).map((r) => ({ name: name.get(r.company_id) ?? "—", scans: r.scans })),
  });
}

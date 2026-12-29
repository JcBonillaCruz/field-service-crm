import type { NextRequest } from "next/server";
import { admin } from "@/lib/push";
import { shareLang } from "@/lib/sales-mail";
import { isToken, loadPortal } from "@/lib/seo-portal-server";
import { portalBrand } from "@/lib/seo-portal-brand";
import { buildPlanPdf } from "@/lib/seo-plan-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso M.5b2 · El plan del cliente como PDF de verdad (se abre, se guarda o se imprime). La llave es su enlace.
export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const db = admin();
  const got = db && isToken(params.token) ? await loadPortal(db, params.token, false).catch(() => null) : null;
  if (!db || !got) return new Response("Not found", { status: 404 });
  const [{ brand }, lang, { data: z }] = await Promise.all([portalBrand(db, got.ids.company), shareLang(got.ids.customer, req.nextUrl.searchParams.get("lang"), req.headers.get("accept-language")), db.from("job_settings").select("timezone").eq("company_id", got.ids.company).maybeSingle()]);
  let zone = (z?.timezone as string | null) || "America/Chicago";
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); } catch { zone = "America/Chicago"; }
  const bytes = await buildPlanPdf(got.view, brand, lang, zone);
  return new Response(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="plan-${got.view.today}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}

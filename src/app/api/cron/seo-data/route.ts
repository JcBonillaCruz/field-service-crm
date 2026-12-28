import { NextResponse, type NextRequest } from "next/server";
import { admin } from "@/lib/push";
import { syncSeo } from "@/lib/seo-connect-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5c · Cada madrugada (Vercel Cron, solo corre en producción): pone al día los datos de los clientes de Marketing.
// Lo que no alcance en 45 segundos se trae solo cuando alguien abre Marketing, o al día siguiente (primero los más atrasados).
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is missing" }, { status: 500 });
  return NextResponse.json(await syncSeo(db, { limit: 500, until: Date.now() + 45000 }));
}

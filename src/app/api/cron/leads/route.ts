import { NextResponse, type NextRequest } from "next/server";
import { admin } from "@/lib/push";
import { appOrigin } from "@/lib/team";
import { processLeadRealerts } from "@/lib/booking-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso 9.3 · Leads que siguen "Nuevo" después de las horas que eligió cada empresa → se vuelve a avisar.
// Lo llama la base de datos cada 15 minutos (pg_cron) con la misma clave que el cron de Vercel.
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = admin();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is missing" }, { status: 500 });
  const realerts = await processLeadRealerts(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  return NextResponse.json({ ok: true, realerts });
}

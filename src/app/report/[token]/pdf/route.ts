import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso 7.7 · El PDF del reporte para el cliente (enlace público). El archivo es privado: se lee con la llave del servidor.
export async function GET(req: Request, { params }: { params: { token: string } }) {
  const { data } = await createClient().rpc("public_service_report", { tok: params.token });
  const p = data as { file_path: string; job_number: string; lang: string } | null;
  if (!p?.file_path) return NextResponse.json({ error: "This link isn't available" }, { status: 404 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Not available" }, { status: 503 });
  const { data: blob } = await db.storage.from("service-reports").download(p.file_path);
  if (!blob) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const name = `${p.lang === "es" ? "reporte-de-servicio" : "service-report"}-${String(p.job_number ?? "").replace(/[^A-Za-z0-9-]+/g, "")}.pdf`;
  const dl = new URL(req.url).searchParams.get("dl") === "1";
  return new NextResponse(Buffer.from(await blob.arrayBuffer()), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${dl ? "attachment" : "inline"}; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageSales } from "@/lib/sales";
import { sendSalesDoc } from "@/lib/sales-send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { id: string; to: string[]; cc?: string[]; bcc?: string[]; subject: string; body: string; attachPdf?: boolean; fileIds?: string[]; reminder?: boolean;
  lang?: string; // Paso 6.2d: idioma en que sale el correo y el PDF (por defecto, el del cliente)
  extra?: { filename: string; content: string }[]; // Paso 5.13: reporte de servicio (PDF armado en el navegador de la oficina)
};

// Manda el correo de verdad (Resend) con el PDF adjunto y el pixel para saber si lo abrió.
// Paso 8: el envío vive en lib/sales-send.ts (lo usa también el conector MCP).
export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canManageSales(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  let b: Body;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const origin = request.headers.get("origin") || `https://${request.headers.get("host")}`;
  const r = await sendSalesDoc({
    supabase, companyId: current.id, actor: { name: user.fullName || user.email, email: user.email }, origin,
    id: b.id, to: b.to, cc: b.cc, bcc: b.bcc, subject: b.subject, body: b.body, attachPdf: b.attachPdf, fileIds: b.fileIds, reminder: b.reminder, lang: b.lang, extra: b.extra,
  });
  if (!r.ok) return NextResponse.json({ error: r.error, ...(r.code ? { code: r.code } : {}) }, { status: r.status });
  return NextResponse.json({ ok: true });
}

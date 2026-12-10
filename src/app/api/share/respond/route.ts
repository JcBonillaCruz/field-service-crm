import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin, docByToken, docUrl, pushToCompany } from "@/lib/push";

export const dynamic = "force-dynamic";

// El cliente acepta (con firma) o rechaza desde el enlace público; al dueño le suena el teléfono
export async function POST(request: NextRequest) {
  const b = await request.json().catch(() => null) as { token?: string; accept?: boolean; sig?: string | null; signer?: string | null } | null;
  if (!b?.token) return NextResponse.json({ result: "not_found" }, { status: 400 });
  const { data } = await createClient().rpc("public_quote_respond", { tok: b.token, accept: Boolean(b.accept), sig: b.sig ?? null, signer: b.signer ?? null });
  if (data === "accepted" || data === "declined") {
    const d = await docByToken(b.token);
    // Paso C.5: orden de cambio → avisa que ya se sumó al proyecto
    const coRow = d ? (await admin()?.from("sales_docs").select("construction_project_id, change_order").eq("id", d.id).maybeSingle())?.data as { construction_project_id: string | null; change_order: unknown } | null : null;
    const isCo = Boolean(coRow?.change_order);
    if (d) await pushToCompany(d.company_id, isCo ? {
      title: data === "accepted" ? `✍️ Change order ${d.number} signed` : `Change order ${d.number} declined`,
      body: data === "accepted" ? `${b.signer || d.customer_name} signed it. It was added to the project contract.` : `${d.customer_name} declined the change order.`,
      url: coRow?.construction_project_id ? `/dashboard/construction/projects/${coRow.construction_project_id}/change-orders/${d.id}` : docUrl(d), tag: `q-${d.id}`,
    } : {
      title: data === "accepted" ? `✍️ Quote ${d.number} accepted & signed` : `Quote ${d.number} declined`,
      body: data === "accepted" ? `${b.signer || d.customer_name} signed it. Convert it to an invoice.` : `${d.customer_name} declined the quote.`,
      url: docUrl(d), tag: `q-${d.id}`,
    });
    // Paso C.4: cotización por etapas → ya se creó el proyecto y la factura del Pago 1 (borrador): avisar al dueño
    if (d && data === "accepted" && !isCo) {
      const sb = admin();
      const { data: pr } = sb ? await sb.from("construction_projects").select("id, number, name").eq("quote_id", d.id).maybeSingle() : { data: null };
      if (pr) {
        const { data: inv } = await sb!.from("sales_docs").select("number, total").eq("construction_project_id", pr.id).eq("kind", "invoice").neq("status", "void").order("created_at").limit(1).maybeSingle();
        const code = `P-${String(pr.number).padStart(4, "0")}`;
        await pushToCompany(d.company_id, {
          title: `🏗️ Project ${code} created`,
          body: inv ? `${pr.name}: Payment 1 invoice ${inv.number} ($${Number(inv.total).toFixed(2)}) is ready as a draft. Review and send it.` : `${pr.name} is ready with its stages and payments.`,
          url: `/dashboard/construction/projects/${pr.id}`, tag: `p-${pr.id}`,
        });
      }
    }
  }
  return NextResponse.json({ result: data });
}

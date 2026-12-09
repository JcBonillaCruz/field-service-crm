import { NextResponse, type NextRequest } from "next/server";
import { admin, pushToCompany } from "@/lib/push";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso C.9b · El cliente aprueba (con firma) o pide cambios desde el enlace del diseño.
// Sin cuenta: se valida solo con el token. A la oficina le suena el teléfono y le llega aviso a la campana.
// =====================================================================
type Body = { token?: string; action?: "approve" | "changes"; name?: string; sig?: string | null; note?: string };

export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Body | null;
  const db = admin();
  const tok = String(b?.token ?? "");
  if (!db || !b || !/^[a-z0-9]{20,80}$/i.test(tok) || (b.action !== "approve" && b.action !== "changes")) return NextResponse.json({ result: "bad_request" }, { status: 400 });
  const { data: o } = await db.from("cabinet_orders").select("id, company_id, number, code, title, customer_id, design_status").eq("share_token", tok).maybeSingle();
  if (!o) return NextResponse.json({ result: "not_found" }, { status: 404 });
  if (o.design_status === "approved") return NextResponse.json({ result: "already_approved" });

  const name = String(b.name ?? "").trim().slice(0, 120);
  const code = (o.code as string | null) || `CAB-${String(o.number).padStart(4, "0")}`;
  let title = "", body = "";
  if (b.action === "approve") {
    const sig = String(b.sig ?? "");
    if (name.length < 2 || !sig.startsWith("data:image/png;base64,") || sig.length > 600_000) return NextResponse.json({ result: "bad_request" }, { status: 400 });
    const { error } = await db.from("cabinet_orders").update({
      design_status: "approved", approved_name: name, approved_at: new Date().toISOString(), approved_sig: sig, design_signed_via: "link", design_change_note: null,
    }).eq("id", o.id).neq("design_status", "approved");
    if (error) return NextResponse.json({ result: "error" }, { status: 500 });
    title = `✍️ ${code} design approved`; body = `${name} signed the design for ${o.title}. You can move it to Cutting.`;
  } else {
    const note = String(b.note ?? "").trim().slice(0, 2000);
    if (note.length < 3) return NextResponse.json({ result: "bad_request" }, { status: 400 });
    const { error } = await db.from("cabinet_orders").update({ design_status: "changes", design_change_note: note, design_change_at: new Date().toISOString() }).eq("id", o.id);
    if (error) return NextResponse.json({ result: "error" }, { status: 500 });
    title = `✏️ ${code}: customer requested changes`; body = note.length > 140 ? `${note.slice(0, 137)}…` : note;
  }
  const href = `/dashboard/construction/shop/${o.id}`;
  // Campana: a dueño, manager y oficina
  const { data: staff } = await db.from("company_members").select("user_id").eq("company_id", o.company_id).eq("is_active", true).in("role", ["owner", "manager", "office"]);
  if (staff?.length) await db.from("job_notices").insert(staff.map((m) => ({ company_id: o.company_id, user_id: m.user_id, kind: "cabinet_design", title, body, href })));
  await pushToCompany(o.company_id, { title, body, url: href, tag: `cab-${o.id}` }).catch(() => 0);
  return NextResponse.json({ result: b.action === "approve" ? "approved" : "changes" });
}

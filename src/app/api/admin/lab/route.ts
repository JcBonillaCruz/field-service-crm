import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 6.26 · Zona de pruebas: empresas demo del superusuario (no cuentan en cobros ni reportes)
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { db, userId } = g;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const industry = String(b.industry || "").trim().slice(0, 80);

  if (b.action === "create") {
    const name = String(b.name || "").trim().slice(0, 80);
    if (!name || !industry) return NextResponse.json({ error: "Name and industry are required" }, { status: 400 });
    // Paso C.0b: mismos datos que llena un cliente nuevo (rubro y contacto · detalles y logo)
    const txt = (k: string, max = 200) => String(b[k] ?? "").trim().slice(0, max) || null;
    const phone = txt("phone", 20);
    const { data, error } = await db.from("companies").insert({
      owner_id: userId, name, industry, is_demo: true, phone,
      email: txt("email"), website: txt("website"), address: txt("address", 300), service_area: txt("service_area"), license_no: txt("license_no", 80), tax_id: txt("tax_id", 40),
    }).select("id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const id = (data as { id: string }).id;
    // Por si el disparador no lo hizo: dueño = superusuario, y cuenta de por vida
    await db.from("company_members").upsert({ company_id: id, user_id: userId, role: "owner", is_active: true }, { onConflict: "company_id,user_id", ignoreDuplicates: true });
    await db.rpc("admin_set_access", { p_company: id, p_last_day: "2099-12-30", p_plan: "courtesy" });
    // Logo (PNG/JPG hasta 2 MB) y datos para los PDF, igual que en el registro normal
    let logoUrl: string | null = null;
    const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(String(b.logo || ""));
    if (m) {
      const buf = Buffer.from(m[2], "base64");
      if (buf.length <= 2 * 1024 * 1024) {
        const path = `${id}/logo-${Date.now()}.${m[1] === "png" ? "png" : "jpg"}`;
        const up = await db.storage.from("org-logos").upload(path, buf, { contentType: `image/${m[1]}`, upsert: true });
        if (!up.error) logoUrl = db.storage.from("org-logos").getPublicUrl(path).data.publicUrl;
      }
    }
    await db.from("sales_prefs").upsert({ company_id: id, logo_url: logoUrl, org_info: { phone: phone ?? "", email: txt("email") ?? "", website: txt("website") ?? "", address: txt("address", 300) ?? "" } });
    return NextResponse.json({ ok: true, id });
  }

  const id = String(b.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad company" }, { status: 400 });
  const { data: c } = await db.from("companies").select("is_demo").eq("id", id).maybeSingle();
  if (!(c as { is_demo?: boolean } | null)?.is_demo) return NextResponse.json({ error: "Only demo companies" }, { status: 400 });

  if (b.action === "industry") {
    if (!industry) return NextResponse.json({ error: "Bad industry" }, { status: 400 });
    const { error } = await db.from("companies").update({ industry }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else if (b.action === "delete") {
    const { error } = await db.from("companies").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else return NextResponse.json({ error: "Bad action" }, { status: 400 });
  return NextResponse.json({ ok: true });
}

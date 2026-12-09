import { headers } from "next/headers";
import { admin, pushToCompany } from "@/lib/push";
import { shareLang } from "@/lib/sales-mail";
import { whiteRow } from "@/lib/white-label";
import { normalizeOrder, orderCode } from "@/lib/cabinet-shop";
import DesignApproval, { type DesignView } from "@/components/shop/DesignApproval";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your cabinet design · Diseño de sus gabinetes", robots: { index: false, follow: false } };

// =====================================================================
// Paso C.9b · Enlace público del diseño de gabinetes (no necesita cuenta)
//   El cliente ve medidas, especificaciones, planos y fotos (y el precio si la oficina lo dejó visible).
//   Firma con el dedo o pide cambios. La primera vez que lo abre, le suena el teléfono a la oficina.
// =====================================================================
export default async function DesignPage({ params, searchParams }: { params: { token: string }; searchParams?: { lang?: string } }) {
  const db = admin();
  const tok = String(params.token ?? "").slice(0, 80);
  const { data: row } = db && /^[a-z0-9]{20,80}$/i.test(tok)
    ? await db.from("cabinet_orders").select("*").eq("share_token", tok).maybeSingle()
    : { data: null };
  const lang = await shareLang((row as { customer_id?: string } | null)?.customer_id, searchParams?.lang, headers().get("accept-language"));
  const es = lang === "es";
  if (!db || !row) {
    return (
      <main lang={lang} className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-6 text-center">
        <div><p className="text-xl font-semibold text-[#0b1f3a]">{es ? "Este enlace no está disponible" : "This link isn't available"}</p>
          <p className="mt-2 text-slate-500">{es ? "Pida a la compañía que se lo mande de nuevo." : "Ask the company to send it again."}</p></div>
      </main>
    );
  }
  const o = normalizeOrder(row as Record<string, unknown>);
  const cid = (row as { company_id: string }).company_id;
  const [{ data: co }, { data: prefs }, { data: cust }, { data: photos }, plan] = await Promise.all([
    db.from("companies").select("name").eq("id", cid).maybeSingle(),
    db.from("sales_prefs").select("logo_url, org_info").eq("company_id", cid).maybeSingle(),
    o.customer_id ? db.from("customers").select("display_name").eq("id", o.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("construction_photos").select("path, shop_kind, caption").eq("cabinet_order_id", o.id).in("shop_kind", ["design", "measure"]).order("created_at").limit(60),
    whiteRow(db, cid),
  ]);
  const list = (photos ?? []) as { path: string; shop_kind: string; caption: string | null }[];
  const signed = list.length ? (await db.storage.from("job-photos").createSignedUrls(list.map((p) => p.path), 60 * 60 * 6)).data ?? [] : [];
  const urlOf = new Map(signed.filter((x) => x.path && x.signedUrl).map((x) => [x.path as string, x.signedUrl]));
  const customer = (cust as { display_name?: string } | null)?.display_name ?? "";
  const company = (co as { name?: string } | null)?.name ?? "";

  // Primera vez que el cliente lo abre: queda "Visto" y le suena el teléfono a la oficina
  if (!o.design_viewed_at) {
    await db.from("cabinet_orders").update({ design_viewed_at: new Date().toISOString() }).eq("id", o.id);
    await pushToCompany(cid, { title: `👀 ${customer || "Your customer"} opened the cabinet design`, body: `${orderCode(o.number)} · ${o.title}`, url: `/dashboard/construction/shop/${o.id}`, tag: `cab-${o.id}` }).catch(() => 0);
  }
  const org = ((prefs as { org_info?: Record<string, string> | null } | null)?.org_info ?? {}) as Record<string, string>;
  const view: DesignView = {
    token: tok, lang, code: orderCode(o.number), title: o.title, customer, company, logo: (prefs as { logo_url?: string | null } | null)?.logo_url ?? null,
    phone: org.phone ?? null, email: org.email ?? null, address: o.address, fulfillment: o.fulfillment, promised: o.promised_date,
    measurements: o.measurements, specs: o.specs, notes: o.design_notes, price: o.design_show_price ? o.price : null,
    status: o.design_status, approvedName: o.approved_name, approvedAt: o.approved_at, approvedSig: o.approved_sig, changeNote: o.design_change_note,
    design: list.filter((p) => p.shop_kind === "design" && urlOf.has(p.path)).map((p) => ({ url: urlOf.get(p.path)!, caption: p.caption ?? "" })),
    site: list.filter((p) => p.shop_kind === "measure" && urlOf.has(p.path)).map((p) => ({ url: urlOf.get(p.path)!, caption: p.caption ?? "" })),
  };
  return (
    <main lang={lang} className="min-h-screen bg-[#eef1f4]">
      <DesignApproval v={view} />
      {!plan.data?.white_label && <p className="pb-8 text-center text-xs text-slate-400">{es ? "Enviado con" : "Sent with"} <b className="text-[#0b1f3a]">Bright</b><b className="text-[#e8713a]">Pro</b></p>}
    </main>
  );
}

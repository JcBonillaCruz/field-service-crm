import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// C.4f · Marca blanca: quien paga BrightPro (plan vigente) quita "Powered by BrightPro" y pone lo suyo.
// También la tiene quien el admin le prenda a mano (company_plans.white_label).
// Devuelve la misma forma que antes ({ data: { white_label } }) para no cambiar a quien la usa.
// =====================================================================
export async function whiteRow(db: SupabaseClient, cid: string): Promise<{ data: { white_label: boolean } | null }> {
  const r = await db.rpc("company_white_label", { cid });
  if (!r.error) return { data: { white_label: Boolean(r.data) } };
  const p = await db.from("company_plans").select("white_label").eq("company_id", cid).maybeSingle();
  return { data: (p.data as { white_label: boolean } | null) ?? null };
}

// Paso P.2: ¿se quita la marca en lo que ve el cliente? = tiene derecho (plan pagado o acceso de por vida) Y la compañía eligió quitarla en Marca.
export async function brandRow(db: SupabaseClient, cid: string): Promise<{ data: { white_label: boolean } | null }> {
  const r = await db.rpc("company_hides_brand", { cid });
  return r.error ? whiteRow(db, cid) : { data: { white_label: Boolean(r.data) } };
}
export const hidesBrand = (p: { white_label?: boolean; pdf_settings?: { show_powered?: boolean } }) => Boolean(p.white_label && !p.pdf_settings?.show_powered);

import { admin } from "@/lib/push";
import { platformSettings } from "@/lib/platform";

// =====================================================================
// Paso 10.4b · Límite suave de usuarios con app: los incluidos en el plan + los extras comprados + los de regalo.
// Cuenta miembros activos e invitaciones pendientes. Las empresas de cortesía no tienen límite.
// Nunca se quita a nadie: solo no deja agregar más y dice cómo conseguir más lugares.
// =====================================================================
export async function seatCheck(companyId: string) {
  const db = admin();
  if (!db) return { ok: true, used: 0, limit: 0 };
  const [s, { data: bill, error }, { count: members }, { count: invites }] = await Promise.all([
    platformSettings(db),
    db.from("company_billing").select("plan, extra_users, gift_users").eq("company_id", companyId).maybeSingle(),
    db.from("company_members").select("user_id", { count: "exact", head: true }).eq("company_id", companyId).eq("is_active", true),
    db.from("company_invites").select("id", { count: "exact", head: true }).eq("company_id", companyId).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()),
  ]);
  if (error || !bill) return { ok: true, used: 0, limit: 0 }; // sin el SQL 10.4b no se limita a nadie
  const b = bill as { plan: string; extra_users: number | null; gift_users: number | null };
  if (b.plan === "courtesy") return { ok: true, used: 0, limit: 0 };
  const limit = (s.included_users ?? 5) + (b.extra_users ?? 0) + (b.gift_users ?? 0);
  const used = (members ?? 0) + (invites ?? 0);
  return { ok: used < limit, used, limit, price: s.extra_user_price ?? 5 };
}

export const seatMessage = (limit: number, price: number) =>
  `Your plan includes ${limit} users with the app. Add another user for $${price}/month in Billing, or remove someone first. · Tu plan incluye ${limit} usuarios con app. Agrega otro por $${price} al mes en Facturación.`;

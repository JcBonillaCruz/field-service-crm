import type { SupabaseClient } from "@supabase/supabase-js";
import type { PortalView, SeoFile } from "@/lib/seo-portal";
import type { Tr } from "@/lib/seo";
import { bizOf, type Recent } from "@/lib/seo-data";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

// Paso M.5b · Solo servidor: lo que ve el cliente con su enlace, ya con sus archivos firmados (6 horas)
export const isToken = (t: unknown): t is string => typeof t === "string" && /^[a-f0-9]{36}$/.test(t);
export const SEO_BUCKET = "seo-files";
type Raw = PortalView & { company_id: string; client_id: string; customer_id: string };

// Paso M.5b2 · Las tareas de ejemplo ya vienen en los dos idiomas: si la agencia no las cambió, el cliente las lee en el suyo
const FACTORY = new Map<string, { en: string; es: string }>();
for (const g of ["ex", "first"] as const) for (const k of Object.keys(en.seo[g])) {
  const p = { en: (en.seo[g] as Record<string, string>)[k], es: (es.seo[g] as Record<string, string>)[k] };
  FACTORY.set(p.en.toLowerCase(), p); FACTORY.set(p.es.toLowerCase(), p);
}
export const both = (x: { title: string; tr: Tr }) => { x.tr = { ...FACTORY.get(x.title.trim().toLowerCase()), ...x.tr }; };

export async function loadPortal(db: SupabaseClient, token: string, seen: boolean): Promise<{ ids: { company: string; client: string; customer: string }; view: PortalView } | null> {
  // Paso M.5c: los números de su negocio van aparte; si fallan, lo demás se ve igual
  const [{ data, error }, biz, reps] = await Promise.all([db.rpc("seo_portal_get", { p_token: token, p_seen: seen }), db.rpc("seo_portal_biz", { p_token: token }), db.rpc("seo_portal_reports", { p_token: token })]);
  if (error) throw new Error(error.message);
  if (!data) return null;
  const { company_id, client_id, customer_id, ...view } = data as Raw;
  const b = biz.data as { recent: Recent; events: string[] | null } | null;
  view.biz = b ? bizOf(b.recent, b.events) : null; // al cliente solo le llegan los números que va a ver
  [...view.plan.steps, ...view.now, ...view.did].forEach(both);
  const all: SeoFile[] = [...view.messages.flatMap((m) => m.files), ...view.approvals.flatMap((a) => a.files), ...(view.quiz ?? []).flatMap((q) => q.files)];
  const sent = (reps.data ?? []) as { month: string; at: string; path: string }[];
  view.reports = [];
  const paths = Array.from(new Set([...all.map((f) => f.path), ...sent.map((r) => r.path)]));
  if (paths.length) {
    const { data: signed } = await db.storage.from(SEO_BUCKET).createSignedUrls(paths, 60 * 60 * 6);
    const url = new Map((signed ?? []).filter((x) => x.path && x.signedUrl).map((x) => [x.path as string, x.signedUrl]));
    for (const f of all) f.url = url.get(f.path) ?? undefined;
    view.reports = sent.flatMap((r) => (url.has(r.path) ? [{ month: r.month, at: r.at, url: url.get(r.path)! }] : []));
  }
  return { ids: { company: company_id, client: client_id, customer: customer_id }, view };
}

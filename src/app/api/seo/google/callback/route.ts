import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { autoMatch, googleExchange, googleLists, googleReady, googleRedirect, googleRevoke, seal } from "@/lib/seo-connect-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5c · Google regresa aquí con el permiso
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams, host = req.headers.get("host") ?? "", redirect = googleRedirect(host);
  const back = (x: string) => { const r = NextResponse.redirect(new URL(`/dashboard/marketing/connections?${x}`, redirect)); r.cookies.set("bp_seo_google", "", { path: "/api/seo/google", maxAge: 0 }); return r; };
  const [state, uid, company] = (req.cookies.get("bp_seo_google")?.value ?? "").split(".");
  const { user, companies } = await getSession(), c = companies.find((x) => x.id === company), db = admin();
  if (!state || q.get("state") !== state || uid !== user.id) return back("e=state");
  if (!c || !subsOn(c.industry) || !(c.role === "owner" || c.role === "manager")) return back("e=boss");
  if (q.get("error") || !q.get("code")) return back("e=denied");
  if (!db || !googleReady()) return back("e=off");
  try {
    const g = await googleExchange(q.get("code")!, redirect);
    if (!g.parts.gsc && !g.parts.ga4) { await googleRevoke(g.access); return back("e=scopes"); }
    if (!g.refresh) return back("e=again");
    const l = await googleLists(g.access, g.parts);
    const { error } = await db.from("seo_connections").upsert({ company_id: c.id, tool: "google", account: g.email.slice(0, 200) || null, secret: seal(g.refresh, `${c.id}:google`), parts: g.parts, list: { gsc: l.gsc ?? [], ga4: l.ga4 ?? [] }, status: "ok", connected_by_name: user.fullName || user.email, created_at: new Date().toISOString(), checked_at: new Date().toISOString() }, { onConflict: "company_id,tool" });
    if (error) throw new Error(error.message);
    const n = await autoMatch(db, c.id, { gsc: l.gsc, ga4: l.ga4 });
    return back(l.err ? `ok=google&e=${l.err === "API_OFF" ? "api" : "list"}` : `ok=google&n=${n}`);
  } catch (e) {
    console.error("seo google:", e instanceof Error ? e.message : e);
    return back("e=failed");
  }
}

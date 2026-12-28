import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { ToolError, autoMatch, googleListsAgain, googleRevoke, lfLocations, seal, unseal } from "@/lib/seo-connect-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5c · Conexiones: probar y guardar la clave de Local Falcon, volver a leer las cuentas, y quitar una conexión. Solo dueño y gerente.
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { do?: string; key?: unknown; tool?: string } | null;
  const { user, current } = await getSession(), db = admin();
  if (!current || !subsOn(current.industry) || !(current.role === "owner" || current.role === "manager")) return bad("NO_ACCESS", 403);
  if (!db || !b) return bad("SERVER", 503);
  const id = current.id;
  try {
    if (b.do === "localfalcon") {
      const key = typeof b.key === "string" ? b.key.trim() : "";
      if (!/^[\x21-\x7e]{12,300}$/.test(key)) return bad("BAD_KEY");
      const lf = await lfLocations(key); // si la clave no sirve, no se guarda
      const { error } = await db.from("seo_connections").upsert({ company_id: id, tool: "localfalcon", account: null, secret: seal(key, `${id}:localfalcon`), parts: {}, list: { lf }, status: "ok", connected_by_name: user.fullName || user.email, created_at: new Date().toISOString(), checked_at: new Date().toISOString() }, { onConflict: "company_id,tool" });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, n: lf.length, matched: await autoMatch(db, id, { lf }) });
    }
    // Clientes nuevos: se buscan sus cuentas en las listas que ya se tienen, sin volver a preguntarle a nadie
    if (b.do === "match") {
      const { data } = await db.from("seo_connections").select("list").eq("company_id", id);
      return NextResponse.json({ ok: true, matched: await autoMatch(db, id, Object.assign({}, ...(data ?? []).map((x) => x.list))) });
    }
    if (b.tool !== "google" && b.tool !== "localfalcon") return bad("BAD_DATA");
    const { data: c } = await db.from("seo_connections").select("secret, parts, list").eq("company_id", id).eq("tool", b.tool).maybeSingle();
    if (!c) return bad("NOT_FOUND", 404);
    if (b.do === "remove") {
      if (b.tool === "google") { try { await googleRevoke(unseal(c.secret, `${id}:google`)); } catch { /* ya no servía */ } }
      const { error } = await db.from("seo_connections").delete().eq("company_id", id).eq("tool", b.tool);
      return error ? bad("SERVER", 500) : NextResponse.json({ ok: true });
    }
    if (b.do === "reload") {
      const secret = unseal(c.secret, `${id}:${b.tool}`);
      const list = b.tool === "localfalcon" ? { lf: await lfLocations(secret) } : await googleListsAgain(secret, c.parts, c.list);
      await db.from("seo_connections").update({ list, status: "ok", checked_at: new Date().toISOString() }).eq("company_id", id).eq("tool", b.tool);
      return NextResponse.json({ ok: true, matched: await autoMatch(db, id, list) });
    }
    return bad("BAD_DATA");
  } catch (e) {
    const code = e instanceof ToolError ? e.code : "FAILED";
    console.error("seo connect:", e instanceof Error ? e.message : e);
    if (b.do === "reload" && code === "RECONNECT") await db.from("seo_connections").update({ status: "error" }).eq("company_id", id).eq("tool", b.tool!);
    return bad(b.do === "localfalcon" && (code === "RECONNECT" || code === "NO_ACCESS") ? "BAD_KEY" : code, 422);
  }
}

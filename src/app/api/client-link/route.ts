import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { admin } from "@/lib/push";
import { pushToUsers } from "@/lib/jobs-notify";
import { EXT } from "@/lib/seo-portal";
import { SEO_BUCKET, isToken, loadPortal } from "@/lib/seo-portal-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =====================================================================
// Paso M.5b · Todo lo que hace el cliente desde su enlace. El enlace es la llave: la base revisa que exista, que esté prendido,
// que los archivos sean suyos y los topes (60 mensajes por hora, 150 archivos al día).
// Los archivos no pasan por aquí: se le da un permiso de un solo uso y suben directo al almacén.
// =====================================================================
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
type Notice = { company: string; href: string; body: string; who: { user: string; title: string }[] } | null;
const CODES: Record<string, number> = { NO_LINK: 404, SLOW_DOWN: 429, ANSWERED: 409, EMPTY: 400, TOO_LONG: 400, BAD_FILES: 400, NO_QUIZ: 409 };

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { token?: string; do?: string; mimes?: unknown } & Record<string, unknown> | null;
  if (!b || !isToken(b.token) || typeof b.do !== "string") return bad("BAD_DATA");
  const db = admin();
  if (!db) return bad("SERVER", 503);
  const { token, ...p } = b;

  if (p.do === "upload") {
    const mimes = Array.isArray(p.mimes) ? p.mimes.filter((m): m is string => typeof m === "string" && m in EXT).slice(0, 10) : [];
    if (!mimes.length) return bad("BAD_FILES");
    const { data: folder, error } = await db.rpc("seo_portal_folder", { p_token: token });
    if (error) return bad(error.message.includes("SLOW_DOWN") ? "SLOW_DOWN" : "SERVER", error.message.includes("SLOW_DOWN") ? 429 : 500);
    if (!folder) return bad("NO_LINK", 404);
    const slots = await Promise.all(mimes.map((m) => db.storage.from(SEO_BUCKET).createSignedUploadUrl(`${folder}/c-${randomUUID()}.${EXT[m]}`)));
    if (slots.some((s) => s.error)) return bad("SERVER", 500);
    return NextResponse.json({ slots: slots.map((s) => ({ path: s.data!.path, url: s.data!.signedUrl })) });
  }
  if (p.do !== "get") {
    const { data, error } = await db.rpc("seo_portal_act", { p_token: token, p });
    if (error) {
      const code = Object.keys(CODES).find((c) => error.message.includes(c));
      if (!code) console.error("client-link:", error.message);
      return bad(code ?? "SERVER", code ? CODES[code] : 500);
    }
    const n = data as Notice;
    // Cada quien recibe el aviso en su idioma: se agrupan los que llevan el mismo título
    if (n) {
      const by = new Map<string, string[]>();
      for (const w of n.who) by.set(w.title, [...(by.get(w.title) ?? []), w.user]);
      await Promise.all(Array.from(by, ([title, ids]) => pushToUsers(db, n.company, ids, { title, body: n.body, url: n.href, tag: `seo-${n.href.slice(-36)}` }).catch(() => 0)));
    }
    if (p.do === "read") return NextResponse.json({ ok: true });
  }
  const got = await loadPortal(db, token, true).catch(() => null);
  return got ? NextResponse.json({ view: got.view }) : bad("NO_LINK", 404);
}

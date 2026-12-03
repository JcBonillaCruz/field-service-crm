import { NextResponse, type NextRequest } from "next/server";
import { ENV_COOKIE, betaReady, requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 6.27 · Cambia los datos del panel entre Production y Beta (solo para el superusuario)
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { env } = await req.json().catch(() => ({})) as { env?: string };
  if (env === "beta" && !betaReady()) return NextResponse.json({ error: "Beta database is not connected" }, { status: 400 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ENV_COOKIE, env === "beta" ? "beta" : "prod", { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}

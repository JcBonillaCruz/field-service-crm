import { NextResponse, type NextRequest } from "next/server";
import { COMPANY_COOKIE } from "@/lib/types";

// Paso 7.2 · Abre la app ya parado en una empresa (lo usa el Test lab para abrir demos de la beta
// desde el panel de producción). Solo cambia la cookie de la empresa elegida; los permisos los revisa la app.
export function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("company") || "";
  const res = NextResponse.redirect(new URL("/dashboard", req.url));
  if (/^[0-9a-f-]{36}$/i.test(id)) res.cookies.set(COMPANY_COOKIE, id, { path: "/", maxAge: 31536000, sameSite: "lax" });
  return res;
}

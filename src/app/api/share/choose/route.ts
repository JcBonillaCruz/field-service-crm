import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Paso C.5: el cliente escoge la opción (A/B/C) de la orden de cambio justo antes de firmar
export async function POST(request: NextRequest) {
  const b = await request.json().catch(() => null) as { token?: string; option?: string } | null;
  if (!b?.token || !b.option) return NextResponse.json({ result: "not_found" }, { status: 400 });
  const { data, error } = await createClient().rpc("public_co_choose", { tok: b.token, opt: b.option });
  return NextResponse.json({ result: error ? "error" : data });
}

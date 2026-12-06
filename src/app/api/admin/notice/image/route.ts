import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 10.4b · Imagen de un anuncio: la sube el super admin al bucket público platform-media (máx. 3 MB)
export async function POST(req: Request) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No image" }, { status: 400 });
  const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[file.type];
  if (!ext) return NextResponse.json({ error: "Use a PNG, JPG or WebP image" }, { status: 400 });
  if (file.size > 3 * 1024 * 1024) return NextResponse.json({ error: "The image is over 3 MB" }, { status: 400 });
  const path = `notices/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await g.db.storage.from("platform-media").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ url: g.db.storage.from("platform-media").getPublicUrl(path).data.publicUrl });
}

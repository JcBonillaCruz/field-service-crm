import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "crypto";
import { admin } from "@/lib/push";
import { appOrigin } from "@/lib/team";
import { confirmToCustomer, loadPublicForm, notifyOffice } from "@/lib/booking-server";
import { LEAD_PHOTO_BUCKET, LEAD_SELECT, Lead, bookableDays, cleanSource } from "@/lib/booking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// =====================================================================
// Paso 9.2 · El cliente manda el formulario público. No necesita cuenta.
// Antispam sin costo: campo trampa (honeypot), tiempo mínimo llenando, límite por IP y por teléfono.
// Lo que llega es un LEAD (solicitud): nunca un trabajo confirmado.
// =====================================================================
const str = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const bad = (code: string, status = 400) => NextResponse.json({ ok: false, error: code }, { status });

export async function POST(req: NextRequest) {
  const db = admin();
  if (!db) return bad("server", 500);
  const fd = await req.formData().catch(() => null);
  if (!fd) return bad("bad_request");

  // Bots: llenan el campo escondido o mandan en menos de 3 segundos → "gracias" pero no se guarda nada
  const rendered = Number(str(fd.get("t"), 20));
  if (str(fd.get("website"), 200) || (rendered && Date.now() - rendered < 3000)) return NextResponse.json({ ok: true });

  const pf = await loadPublicForm(db, str(fd.get("company"), 60), str(fd.get("form"), 60));
  if (!pf || !pf.form.is_active) return bad("not_available", 404);
  const F = new Map(pf.form.fields.filter((f) => f.show).map((f) => [f.key, f]));
  const need = (k: string) => Boolean(F.get(k as never)?.required);

  const lang = str(fd.get("lang"), 2) === "es" ? "es" : "en";
  const phone = F.has("phone") ? str(fd.get("phone"), 30) : "";
  const digits = phone.replace(/\D/g, "");
  const email = F.has("email") ? str(fd.get("email"), 120).toLowerCase() : "";
  const zip = F.has("zip") ? str(fd.get("zip"), 10).replace(/[^\d-]/g, "") : "";
  const note = F.has("note") ? str(fd.get("note"), 1000) : "";
  const service = F.has("service") ? str(fd.get("service"), 80) : "";
  const sqftRaw = F.has("sqft") ? Number(str(fd.get("sqft"), 8).replace(/\D/g, "")) : 0;
  const start = F.has("datetime") ? str(fd.get("start"), 40) : "";

  // Si la empresa no pide nombre, el lead se guarda con el teléfono o el correo
  const name = (F.has("name") ? str(fd.get("name"), 80) : "") || phone || email || "Customer";
  const errors: string[] = [];
  if (F.has("name") && need("name") && name.length < 2) errors.push("name");
  if ((digits && (digits.length < 10 || digits.length > 15)) || (!digits && need("phone"))) errors.push("phone");
  if (!digits && !email) errors.push(F.has("phone") ? "phone" : "email");
  if ((email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) || (!email && need("email"))) errors.push("email");
  if ((zip && !/^\d{5}(-\d{4})?$/.test(zip)) || (!zip && need("zip"))) errors.push("zip");
  if (!note && need("note")) errors.push("note");
  if (F.has("service")) {
    const ok = pf.form.services.some((s) => s.en === service || s.es === service);
    if ((service && !ok) || (!service && need("service"))) errors.push("service");
  }
  if (sqftRaw && (sqftRaw < 100 || sqftRaw > 200000)) errors.push("sqft");
  else if (!sqftRaw && need("sqft")) errors.push("sqft");

  // Dirección (viene ya separada si la eligió de Google; si no, la calle como la escribió)
  let address: Record<string, string | number> | null = null;
  if (F.has("address")) {
    const street = str(fd.get("street"), 160);
    if (street) {
      address = { street, unit: str(fd.get("unit"), 30), city: str(fd.get("city"), 60), state: str(fd.get("state"), 30), zip: str(fd.get("addr_zip"), 10) || zip };
      const lat = Number(fd.get("lat")), lng = Number(fd.get("lng"));
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) { address.lat = lat; address.lng = lng; }
    } else if (need("address")) errors.push("address");
  }
  // El horario tiene que ser uno de los que se ofrecen (no se puede inventar uno)
  let slot: { start: string; end: string } | null = null;
  if (F.has("datetime")) {
    if (start) {
      slot = bookableDays(pf.form.hours, pf.brand.timezone).flatMap((d) => d.slots).find((s) => s.start === start) ?? null;
      if (!slot) errors.push("datetime");
    } else if (need("datetime")) errors.push("datetime");
  }
  const files = F.has("photos") ? fd.getAll("photos").filter((x): x is File => typeof x === "object" && "arrayBuffer" in x).slice(0, 3) : [];
  if (files.some((f) => f.size > 6 * 1024 * 1024 || !/^image\//.test(f.type))) errors.push("photos");
  if (need("photos") && !files.length) errors.push("photos");
  if (errors.length) return NextResponse.json({ ok: false, error: "invalid", fields: errors }, { status: 400 });

  // Límite: 6 por hora desde la misma conexión, 3 por hora del mismo teléfono a la misma empresa
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`${ip}|${process.env.CRON_SECRET ?? "brightpro"}`).digest("hex").slice(0, 32);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [byIp, byPhone] = await Promise.all([
    db.from("leads").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gt("created_at", hourAgo),
    digits ? db.from("leads").select("id", { count: "exact", head: true }).eq("company_id", pf.companyId).eq("phone_digits", digits).gt("created_at", hourAgo) : Promise.resolve({ count: 0 }),
  ]);
  if ((byIp.count ?? 0) >= 6 || (byPhone.count ?? 0) >= 3) return bad("too_many", 429);

  const src = cleanSource(str(fd.get("src"), 20));
  const { data: row, error } = await db.from("leads").insert({
    company_id: pf.companyId, form_id: pf.form.id, form_name: pf.form.name, source: src, name, phone: phone || null, phone_digits: digits || null,
    email: email || null, zip: zip || (address?.zip as string) || null, address, service: service || null,
    preferred_start: slot?.start ?? null, preferred_end: slot?.end ?? null, note: note || null, sqft: sqftRaw || null, lang, ip_hash: ipHash,
  }).select(LEAD_SELECT).single();
  if (error || !row) { console.error("lead insert:", error?.message); return bad("server", 500); }
  const lead = row as Lead;

  // Fotos (privadas): <empresa>/<lead>/n.jpg
  if (files.length) {
    const paths: string[] = [];
    await Promise.all(files.map(async (f, i) => {
      const ext = (f.type.split("/")[1] || "jpg").replace("jpeg", "jpg").slice(0, 5);
      const path = `${pf.companyId}/${lead.id}/${i + 1}.${ext}`;
      const up = await db.storage.from(LEAD_PHOTO_BUCKET).upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: true });
      if (!up.error) paths.push(path);
    }));
    if (paths.length) { await db.from("leads").update({ photos: paths.sort() }).eq("id", lead.id); lead.photos = paths; }
  }
  await db.from("booking_forms").update({ submissions: (pf.form.submissions ?? 0) + 1 }).eq("id", pf.form.id);

  const origin = appOrigin(`https://${req.headers.get("host")}`);
  await Promise.all([notifyOffice(db, lead, origin).catch(() => null), confirmToCustomer(pf, lead).catch(() => false)]);
  return NextResponse.json({ ok: true });
}

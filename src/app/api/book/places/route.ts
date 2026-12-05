import { NextResponse, type NextRequest } from "next/server";
import { admin } from "@/lib/push";
import { PLACES_MIN_CHARS, parseComponents, type PlaceSuggestion } from "@/lib/places";
import { companyCenter, googleFetch, okSession, placesKey } from "@/lib/places-server";
import { loadPublicForm } from "@/lib/booking-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso 9.2 · Autocompletar de Google en el formulario público (sin cuenta).
// Solo funciona para un formulario activo que pide dirección, y cuenta en el límite diario de esa empresa.
type Auto = { suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string }; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } } }[] };
type Det = { addressComponents?: { longText?: string; shortText?: string; types?: string[] }[]; location?: { latitude?: number; longitude?: number } };
const cap = () => Math.max(0, Math.floor(Number(process.env.GOOGLE_PLACES_DAILY_CAP) || 0));

export async function POST(req: NextRequest) {
  const key = placesKey(); const db = admin();
  if (!key || !db) return NextResponse.json({ off: true });
  const b = await req.json().catch(() => null) as { company?: string; form?: string; op?: string; input?: string; id?: string; session?: string } | null;
  if (!b || !okSession(b.session)) return NextResponse.json({ error: "bad" }, { status: 400 });
  const pf = await loadPublicForm(db, String(b.company ?? ""), String(b.form ?? ""));
  if (!pf || !pf.form.is_active || !pf.form.fields.some((f) => f.key === "address" && f.show)) return NextResponse.json({ off: true });

  if (b.op === "pick") {
    const id = typeof b.id === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(b.id) ? b.id : "";
    if (!id) return NextResponse.json({ error: "bad" }, { status: 400 });
    const take = await db.rpc("places_take_booking", { p_company: pf.companyId, p_kind: "pick", p_cap: cap() });
    if (take.error || !(take.data as { ok?: boolean })?.ok) return NextResponse.json({ off: true });
    const j = await googleFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}?sessionToken=${encodeURIComponent(b.session!)}&languageCode=en`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "addressComponents,location" },
    }) as Det | undefined;
    if (!j?.addressComponents) return NextResponse.json({ off: true });
    return NextResponse.json({ address: parseComponents(j.addressComponents), lat: j.location?.latitude ?? null, lng: j.location?.longitude ?? null });
  }

  const input = typeof b.input === "string" ? b.input.trim().slice(0, 120) : "";
  if (input.length < PLACES_MIN_CHARS) return NextResponse.json({ suggestions: [] });
  const [take, center] = await Promise.all([
    db.rpc("places_take_booking", { p_company: pf.companyId, p_kind: "search", p_cap: cap() }),
    companyCenter(db, pf.companyId).catch(() => null),
  ]);
  if (take.error || !(take.data as { ok?: boolean })?.ok) return NextResponse.json({ off: true });
  const body: Record<string, unknown> = { input, sessionToken: b.session, languageCode: "en", includedRegionCodes: ["us"], includedPrimaryTypes: ["street_address", "premise", "subpremise"] };
  if (center) body.locationBias = { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: 50000 } };
  const j = await googleFetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat" },
    body: JSON.stringify(body),
  }) as Auto | undefined;
  if (!j) return NextResponse.json({ off: true });
  const suggestions: PlaceSuggestion[] = (j.suggestions ?? []).map((s) => s.placePrediction).filter((p) => p?.placeId).slice(0, 5)
    .map((p) => ({ id: p!.placeId!, main: p!.structuredFormat?.mainText?.text || p!.text?.text || "", secondary: p!.structuredFormat?.secondaryText?.text || "" }));
  return NextResponse.json({ suggestions });
}

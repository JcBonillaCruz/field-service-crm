import { NextResponse, type NextRequest } from "next/server";
import { PLACES_MIN_CHARS, type PlaceSuggestion } from "@/lib/places";
import { companyCenter, googleFetch, okCenter, okSession, placesContext, placesKey, placesSignupOk, takePlaces } from "@/lib/places-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso 6.8 · Sugerencias de dirección mientras escribes (Google Places Autocomplete New)
type G = { suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string }; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } } }[] };

export async function POST(request: NextRequest) {
  const key = placesKey();
  if (!key) return NextResponse.json({ off: "nokey" });
  const ctx = await placesContext();
  const b = await request.json().catch(() => null) as { input?: unknown; session?: unknown; country?: unknown; center?: unknown } | null;
  const input = typeof b?.input === "string" ? b.input.trim().slice(0, 120) : "";
  const country = typeof b?.country === "string" && /^[A-Za-z]{2}$/.test(b.country) ? b.country.toLowerCase() : "us";
  if (input.length < PLACES_MIN_CHARS || !okSession(b?.session)) return NextResponse.json({ suggestions: [] });

  // El permiso/contador y el centro van al mismo tiempo (el navegador manda el centro que ya conoce)
  // Sin compañía (registro nuevo / empresa de prueba) o compañía que no es suya: tope por persona (C.0f)
  let take: Awaited<ReturnType<typeof takePlaces>> | null = ctx ? await takePlaces(ctx.sb, ctx.companyId, "search") : null;
  if (!take || (!take.ok && take.off === "denied")) {
    if (!(await placesSignupOk())) return ctx ? NextResponse.json({ off: "denied" }) : NextResponse.json({ error: "Not allowed" }, { status: 403 });
    take = null;
  }
  if (take && !take.ok) return NextResponse.json({ off: take.off });
  const center = okCenter(b?.center) ? (b!.center as { lat: number; lng: number }) : take && ctx ? await companyCenter(ctx.sb, ctx.companyId).catch(() => null) : null;
  const body: Record<string, unknown> = {
    input, sessionToken: b!.session, languageCode: "en",
    includedRegionCodes: [country],
    includedPrimaryTypes: ["street_address", "premise", "subpremise"],
  };
  if (center) body.locationBias = { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: 50000 } };

  const j = await googleFetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat" },
    body: JSON.stringify(body),
  }) as G | undefined;
  if (!j) return NextResponse.json({ off: "error" });
  const suggestions: PlaceSuggestion[] = (j.suggestions ?? []).map((s) => s.placePrediction).filter((p) => p?.placeId).slice(0, 5).map((p) => ({
    id: p!.placeId!,
    main: p!.structuredFormat?.mainText?.text || p!.text?.text || "",
    secondary: p!.structuredFormat?.secondaryText?.text || "",
  }));
  return NextResponse.json({ suggestions, center });
}

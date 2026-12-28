import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { admin } from "@/lib/push";
import { shareLang } from "@/lib/sales-mail";
import { portalBrand } from "@/lib/seo-portal-brand";
import { isToken, loadPortal } from "@/lib/seo-portal-server";
import Portal from "@/components/seo/portal/Portal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu cuenta · Your account", robots: { index: false, follow: false }, referrer: "no-referrer", manifest: null };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

// =====================================================================
// Paso M.5b · Enlace del cliente de una agencia de marketing (no necesita cuenta).
// ?preview=1 = la agencia lo mira "como cliente": no cuenta como visto y no deja mandar nada.
// =====================================================================
export default async function Page({ params, searchParams: q }: { params: { token: string }; searchParams: { lang?: string; t?: string; preview?: string } }) {
  const db = admin(), preview = q.preview === "1";
  const got = db && isToken(params.token) ? await loadPortal(db, params.token, !preview) : null;
  const lang = await shareLang(got?.ids.customer, q.lang ?? cookies().get("bp_client_lang")?.value, headers().get("accept-language"));
  if (!db || !got) {
    const es = lang === "es";
    return <main lang={lang} className="flex min-h-dvh items-center justify-center bg-[#f6f8f9] px-6 text-center"><div><p className="text-xl font-semibold text-[#0b1f3a]">{es ? "Este enlace no está disponible" : "This link isn't available"}</p><p className="mt-2 text-[#55657a]">{es ? "Pide a tu agencia que te lo mande de nuevo." : "Ask your agency to send it again."}</p></div></main>;
  }
  const { brand, email } = await portalBrand(db, got.ids.company);
  const view = { ...got.view, access_email: got.view.access_email ?? email };
  return <Portal token={params.token} lang={lang} first={view} preview={preview} tab={q.t} brand={brand} />;
}

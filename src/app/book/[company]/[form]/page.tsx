import type { Metadata } from "next";
import { headers } from "next/headers";
import { admin } from "@/lib/push";
import { loadPublicForm } from "@/lib/booking-server";
import { bookableDays, cleanSource, dayInTz } from "@/lib/booking";
import BookingPublic from "@/components/booking/BookingPublic";

export const dynamic = "force-dynamic";

type P = { params: { company: string; form: string }; searchParams?: { src?: string; lang?: string; embed?: string } };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const db = admin();
  const pf = db ? await loadPublicForm(db, params.company, params.form) : null;
  const name = pf?.brand.companyName ?? "Book online";
  return { title: pf ? `${pf.form.title_en || pf.form.name} · ${name}` : "Book online", robots: { index: false, follow: false } };
}

// =====================================================================
// Paso 9.2 · Página pública del formulario: app.brightproapp.com/book/<empresa>/<formulario>?src=google
// Sin cuenta, pocos pasos, botones grandes. Lo que manda el cliente entra como Lead.
// =====================================================================
export default async function BookPage({ params, searchParams }: P) {
  const db = admin();
  const pf = db ? await loadPublicForm(db, params.company, params.form) : null;
  const accept = headers().get("accept-language") ?? "";
  const browserEs = /^es\b/i.test(accept.trim());
  if (!pf || !pf.form.is_active) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-6 text-center">
        <div className="max-w-sm">
          {pf?.brand.logoUrl && <img src={pf.brand.logoUrl} alt={pf.brand.companyName} className="mx-auto mb-5 max-h-14 max-w-[180px] object-contain" />}
          <p className="text-xl font-semibold text-[#0b1f3a]">{browserEs ? "Este formulario no está disponible" : "This form isn't available right now"}</p>
          <p className="mt-2 text-slate-500">{browserEs ? "Comuníquese directamente con el negocio." : "Please contact the business directly."}{pf?.phone ? ` ${pf.phone}` : ""}</p>
        </div>
      </main>
    );
  }
  const lang = searchParams?.lang === "es" || searchParams?.lang === "en" ? searchParams.lang : browserEs ? "es" : pf.form.default_lang;
  const askTime = pf.form.fields.some((f) => f.key === "datetime" && f.show);
  return (
    <BookingPublic
      companySlug={pf.companySlug} form={pf.form} company={pf.brand.companyName} logoUrl={pf.form.logo_url || pf.brand.logoUrl} phone={pf.phone} website={pf.website}
      accent={pf.form.color || pf.brandColor} whiteLabel={pf.whiteLabel} initialLang={lang} source={cleanSource(searchParams?.src)}
      embed={searchParams?.embed === "1"} days={askTime ? bookableDays(pf.form.hours, pf.brand.timezone) : []} timezone={pf.brand.timezone} today={dayInTz(new Date(), pf.brand.timezone)}
    />
  );
}

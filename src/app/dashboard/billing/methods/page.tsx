import { getLocale, getTranslations } from "next-intl/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { stripeReady } from "@/lib/stripe";
import { autoPayFor, listCards } from "@/lib/bp-billing";
import CardsView from "@/components/billing/CardsView";

export const dynamic = "force-dynamic";

// Paso 10.4b · Facturación › Formas de pago
export default async function BillingMethods() {
  const { current } = await getSession();
  const t = await getTranslations("billingPage");
  const locale = await getLocale();
  const db = admin();
  if (!current || !db) return null;
  if (!stripeReady()) return <section className="rounded-2xl border border-[#e6e9ed] bg-white p-6 text-[14px] text-[#5b6675]">{t("noStripe")}</section>;
  const [cards, auto] = await Promise.all([listCards(db, current.id).catch(() => []), autoPayFor(db, current.id)]);
  const renewal = auto?.next ? new Date(auto.next).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : null;
  return (
    <>
      <div><h1 className="text-[21px] font-extrabold text-[#0b1f3a]">{t("nav.methods")}</h1><p className="mt-1 text-[14px] text-[#5b6675]">{t("methodsSub")}</p></div>
      <CardsView cards={cards} renewal={renewal} />
    </>
  );
}

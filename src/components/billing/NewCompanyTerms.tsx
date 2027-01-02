"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

export type Terms = { kind: "first" | "extra" | "same" | "free"; until: string; days: number; users: number; price: number };
export type MainCard = { id: string; name: string; brand: string; last4: string };
export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const cardName = (c: MainCard) => `${c.brand.replace(/^\w/, (x) => x.toUpperCase())} •••• ${c.last4}`;

// Solo al crear OTRA compañía: qué cuesta y con qué tarjeta se paga
export function useNewCompanyTerms(on: boolean) {
  const [x, setX] = useState<{ terms: Terms | null; main: MainCard | null; ready: boolean }>({ terms: null, main: null, ready: !on });
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch("/api/account/company", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((j) => { if (live) setX({ terms: j?.terms ?? null, main: j?.main ?? null, ready: true }); });
    return () => { live = false; };
  }, [on]);
  return x;
}

// Paso N.8 · Antes de crear otra compañía: cuánto cuesta, cuándo se cobra y que su equipo es aparte
export default function NewCompanyTerms({ x, main }: { x: Terms; main: MainCard | null }) {
  const t = useTranslations("newCompanyTerms");
  const locale = useLocale();
  const d = new Date(new Date(x.until).getTime() - 1000).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  const ended = new Date(x.until).getTime() <= Date.now();
  return (
    <div className="mb-6 rounded-xl bg-[#e9f7f4] px-4 py-3 text-left text-[#0b1f3a]">
      <p className="text-[15px] font-bold">{x.kind === "extra" ? t("extra", { v: usd(x.price) }) : x.kind === "first" ? t("first", { n: x.days, v: usd(x.price) }) : x.kind === "free" ? t("free") : t(ended ? "ended" : "same", { d })}</p>
      {x.kind === "extra" && <p className="mt-0.5 text-[13.5px] text-[#334155]">{main ? t("extraHint", { k: cardName(main) }) : t("extraNoCard")}</p>}
      {x.kind === "same" && <p className="mt-0.5 text-[13.5px] text-[#334155]">{t("sameHint", { v: usd(x.price) })}</p>}
      <p className="mt-0.5 text-[13.5px] text-[#334155]">{t("team", { n: x.users })}</p>
    </div>
  );
}

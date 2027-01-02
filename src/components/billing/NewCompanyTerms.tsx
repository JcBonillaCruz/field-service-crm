"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";

type Terms = { kind: "first" | "extra" | "same" | "free"; until: string; days: number; users: number; price: number };
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// Paso N.6 · Antes de crear otra compañía: cuántos días tiene de prueba, cuánto cuesta después y que su equipo es aparte
export default function NewCompanyTerms() {
  const t = useTranslations("newCompanyTerms");
  const locale = useLocale();
  const [x, setX] = useState<Terms | null>(null);
  useEffect(() => { let on = true; createClient().rpc("new_company_terms").then(({ data }) => { if (on && data) setX(data as Terms); }); return () => { on = false; }; }, []);
  if (!x) return null;
  const d = new Date(new Date(x.until).getTime() - 1000).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  const ended = new Date(x.until).getTime() <= Date.now();
  return (
    <div className="mb-6 rounded-xl bg-[#e9f7f4] px-4 py-3 text-left text-[#0b1f3a]">
      <p className="text-[15px] font-bold">{x.kind === "extra" ? t("extra", { n: x.days, v: usd(x.price) }) : x.kind === "first" ? t("first", { n: x.days, v: usd(x.price) }) : x.kind === "free" ? t("free") : t(ended ? "ended" : "same", { d })}</p>
      {x.kind === "extra" && <p className="mt-0.5 text-[13.5px] text-[#334155]">{t("extraHint", { d })}</p>}
      {x.kind === "same" && <p className="mt-0.5 text-[13.5px] text-[#334155]">{t("sameHint", { v: usd(x.price) })}</p>}
      <p className="mt-0.5 text-[13.5px] text-[#334155]">{t("team", { n: x.users })}</p>
    </div>
  );
}

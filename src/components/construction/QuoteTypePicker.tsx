"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { SimpleQuoteArt, StagedQuoteArt } from "@/components/AppIcons";

// =====================================================================
// Paso C.4 · "Tipo de cotización": Sencilla (azul) / Por etapas (teal)
// Solo sale en el módulo Construcción (construcción, remodelación, pintura, gabinetes…).
// Los demás módulos usan la cotización normal sin este selector.
// =====================================================================


function Opt({ on, href, art, title, sub }: { on: boolean; href: string; art: React.ReactNode; title: string; sub: string }) {
  const body = (
    <>
      <span className="shrink-0">{art}</span>
      <span className="min-w-0 text-left"><b className="block text-[13px] text-[#0b1f3a]">{title}</b><span className="block text-[11px] font-medium text-[#7a8899]">{sub}</span></span>
    </>
  );
  const cls = `group flex items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-1.5 transition-colors duration-100 ${on ? "border-[#0f766e] bg-[#f3fbf8]" : "border-[#e3e9ec] bg-white hover:border-[#14a39a] hover:bg-[#e9f7f4]"}`;
  return on ? <div className={cls} aria-current="true">{body}</div> : <Link prefetch={false} href={href} replace className={cls}>{body}</Link>;
}

export function QuoteTypePicker({ value, sencillaHref, stagedHref }: { value: "simple" | "staged"; sencillaHref: string; stagedHref: string }) {
  const t = useTranslations("cquote");
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3 sm:px-5">
      <span className="text-[12.5px] font-semibold text-[#5b6b80]">{t("type")}</span>
      <Opt on={value === "simple"} href={sencillaHref} art={<SimpleQuoteArt size={42} />} title={t("simple")} sub={t("simpleSub")} />
      <Opt on={value === "staged"} href={stagedHref} art={<StagedQuoteArt size={42} />} title={t("staged")} sub={t("stagedSub")} />
    </section>
  );
}

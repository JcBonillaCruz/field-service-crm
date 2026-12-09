"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

// =====================================================================
// Paso C.4 · "Tipo de cotización": Sencilla (azul) / Por etapas (teal)
// Solo sale en el módulo Construcción (construcción, remodelación, pintura, gabinetes…).
// Los demás módulos usan la cotización normal sin este selector.
// =====================================================================

const SIMPLE_I = "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h4";
const STAGED_I = "M3 3v18h18M7 14h3v4H7zM12 10h3v8h-3zM17 6h3v12h-3z";

function Opt({ on, href, grad, shadow, icon, title, sub }: { on: boolean; href: string; grad: string; shadow: string; icon: string; title: string; sub: string }) {
  const body = (
    <>
      <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] text-white transition-transform duration-150 group-hover:scale-105" style={{ background: grad, boxShadow: shadow }}>
        <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
      </span>
      <span className="min-w-0 text-left"><b className="block text-[13px] text-[#0b1f3a]">{title}</b><span className="block text-[11px] font-medium text-[#7a8899]">{sub}</span></span>
    </>
  );
  const cls = `group flex items-center gap-2.5 rounded-xl border-[1.5px] px-3.5 py-2 transition-colors duration-100 ${on ? "border-[#0f766e] bg-[#f3fbf8]" : "border-[#e3e9ec] bg-white hover:border-[#14a39a] hover:bg-[#e9f7f4]"}`;
  return on ? <div className={cls} aria-current="true">{body}</div> : <Link prefetch={false} href={href} replace className={cls}>{body}</Link>;
}

export function QuoteTypePicker({ value, sencillaHref, stagedHref }: { value: "simple" | "staged"; sencillaHref: string; stagedHref: string }) {
  const t = useTranslations("cquote");
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3 sm:px-5">
      <span className="text-[12.5px] font-semibold text-[#5b6b80]">{t("type")}</span>
      <Opt on={value === "simple"} href={sencillaHref} grad="linear-gradient(135deg,#60a5fa,#2563eb)" shadow="0 6px 14px rgba(37,99,235,.28)" icon={SIMPLE_I} title={t("simple")} sub={t("simpleSub")} />
      <Opt on={value === "staged"} href={stagedHref} grad="linear-gradient(135deg,#2dd4bf,#0f766e)" shadow="0 6px 14px rgba(15,118,110,.28)" icon={STAGED_I} title={t("staged")} sub={t("stagedSub")} />
    </section>
  );
}

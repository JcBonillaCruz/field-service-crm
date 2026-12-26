"use client";

import { useTranslations } from "next-intl";
import { useFmt } from "@/i18n/useFmt";
import { fromIsoDay } from "@/lib/jobs";
import { Permit, TONES, Tone, needOf, toneOf } from "@/lib/permits";

export function PermitArt({ size = 42, tone }: { size?: number; tone?: Tone }) {
  const c = tone ? TONES[tone].fg : "#0b1f3a";
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill={tone ? TONES[tone].bg : "#e8eefb"} />
      <path d="M14 10h14l7 7v21H14z" fill="#fff" stroke="#2f5fb0" strokeWidth="1.6" strokeLinejoin="round" /><path d="M28 10v7h7" fill="#cfdcf4" stroke="#2f5fb0" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M18 21h9M18 25h12" stroke="#9db4dc" strokeWidth="1.8" strokeLinecap="round" /><circle cx="30" cy="33" r="6.4" fill={c} />
      {tone === "red" ? <path d="M27.8 30.8l4.4 4.4M32.2 30.8l-4.4 4.4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        : tone === "orange" ? <path d="M30 29.6v3.8M30 36.2v.1" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          : <path d="M27.3 33l2 2 3.4-3.8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />}
    </svg>
  );
}

// "Inspección hoy, 9:00 a. m." · "Pídelo a la ciudad"…
export function usePermitText() {
  const t = useTranslations("permits");
  const f = useFmt();
  const clock = (s: string | null) => { if (!s) return ""; const [h, m] = s.split(":").map(Number); return f.time(new Date(2000, 0, 1, h, m)); };
  const day = (s: string | null) => (s ? f.dayShort(fromIsoDay(s)) : "");
  const hours = (p: Pick<Permit, "inspect_from" | "inspect_to">) => [clock(p.inspect_from), clock(p.inspect_to)].filter(Boolean).join(" – ");
  return {
    t, day, hours,
    need: (p: Permit) => { const n = needOf(p); return t(`need.${n}`, { day: day(p.inspect_on), hours: hours(p) || t("noHour") }); },
    short: (p: Permit) => t(`short.${needOf(p)}`),
    kind: (k: string) => t(`kind.${k}`),
  };
}
export function PermitPill({ p, big = false }: { p: Permit; big?: boolean }) {
  const x = usePermitText(), c = TONES[toneOf(p)];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ${big ? "px-3 py-1 text-[13px]" : "px-2.5 py-0.5 text-[12px]"}`} style={{ color: c.fg, background: c.bg }}><span className="h-2 w-2 rounded-full" style={{ background: c.line }} />{x.short(p)}</span>;
}

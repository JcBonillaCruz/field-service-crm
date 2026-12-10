"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { KIND_ICON, KIND_STYLE, NOTICE_ICONS, NoticeKind, inkOn, isHex } from "@/lib/notice-kinds";
import { useScrollLock } from "@/lib/use-scroll-lock";

export type Notice = {
  id: string; title: string; body: string; tone: string;
  kind?: string | null; placement?: string | null; countdown?: boolean | null;
  cta_label?: string | null; cta_url?: string | null; video_url?: string | null; expires_at?: string | null;
  bg_color?: string | null; text_color?: string | null; accent_color?: string | null; icon?: string | null; image_url?: string | null;
};

// =====================================================================
// Paso 6.27 → 10.4b · Anuncios de BrightPro con los colores, ícono e imagen que escoge el super admin.
// Barra arriba (en el celular una franja de 56 px: título + contador + Ver + ×), tarjeta en la esquina o ventana.
// El contador baja segundo a segundo. Al cerrarlo ya no sale (o vuelve al día siguiente, si así se mandó).
// =====================================================================
export type Look = { bg: string; ink: string; sub: string; accent: string; accentInk: string; chip: string; icon: string };
export function lookOf(n: Notice): Look {
  const k = (n.kind && n.kind in KIND_STYLE ? n.kind : "notice") as NoticeKind;
  const base = KIND_STYLE[k];
  const bg = isHex(n.bg_color) ? n.bg_color : base.tint;
  const ink = isHex(n.text_color) ? n.text_color : isHex(n.bg_color) ? inkOn(n.bg_color) : base.ink;
  const accent = isHex(n.accent_color) ? n.accent_color : isHex(n.bg_color) ? "#e8713a" : base.ink;
  const dark = inkOn(bg) === "#ffffff";
  return { bg, ink, sub: dark ? "rgba(255,255,255,0.82)" : "#334155", accent, accentInk: inkOn(accent), chip: dark ? "rgba(255,255,255,0.16)" : "rgba(11,31,58,0.06)",
    icon: NOTICE_ICONS[n.icon && NOTICE_ICONS[n.icon] ? n.icon : KIND_ICON[k]] };
}

function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [on]);
  return now;
}
export function splitTime(until: string, now: number) {
  const ms = Math.max(0, new Date(until).getTime() - now);
  const p = (x: number) => String(x).padStart(2, "0");
  return { d: String(Math.floor(ms / 864e5)), h: p(Math.floor((ms % 864e5) / 36e5)), m: p(Math.floor((ms % 36e5) / 6e4)), s: p(Math.floor((ms % 6e4) / 1e3)) };
}

export function Clock({ until, look, boxes }: { until: string; look: Look; boxes?: boolean }) {
  const t = useTranslations("notice");
  const c = splitTime(until, useNow(true));
  if (!boxes) return <span className="whitespace-nowrap font-extrabold tabular-nums">{c.d}d : {c.h}h : {c.m}m : {c.s}s</span>;
  return (
    <span className="flex gap-1">
      {([[c.d, t("u.d")], [c.h, t("u.h")], [c.m, t("u.m")], [c.s, t("u.s")]] as const).map(([v, u]) => (
        <span key={u} className="flex min-w-[38px] flex-col items-center justify-center rounded-lg px-1 py-1 leading-none" style={{ background: look.chip }}>
          <b className="text-[13px] tabular-nums">{v}</b><span className="mt-0.5 text-[9px] opacity-75">{u}</span>
        </span>
      ))}
    </span>
  );
}

const X = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>;
export const Icon = ({ d, size = 16 }: { d: string; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const ext = (u: string) => !u.startsWith("/");

function Detail({ n, onClose }: { n: Notice; onClose: () => void }) {
  const t = useTranslations("notice");
  const look = lookOf(n);
  useScrollLock(true);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0b1f3a]/70 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={n.title} className="w-full max-w-[420px] overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.35)]">
        {n.image_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={n.image_url} alt="" className="h-[170px] w-full object-cover" />
          : <div className="flex h-[110px] items-center justify-center" style={{ background: look.bg, color: look.ink }}><Icon d={look.icon} size={40} /></div>}
        <div className="p-5">
          <p className="text-[18px] font-extrabold text-[#0b1f3a]">{n.title}</p>
          <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-[#475569]">{n.body}</p>
          {n.countdown && n.expires_at && <div className="mt-3 text-[#0b1f3a]"><Clock until={n.expires_at} look={{ ...look, chip: "#f1f4f6" }} boxes /></div>}
          <div className="mt-4 flex flex-wrap gap-2.5">
            {n.cta_url && <a href={n.cta_url} onClick={onClose} {...(ext(n.cta_url) ? { target: "_blank", rel: "noreferrer" } : {})} className="whitespace-nowrap rounded-xl px-4 py-2.5 text-[14px] font-bold" style={{ background: look.accent, color: look.accentInk }}>{n.cta_label || t("learnMore")}</a>}
            {n.video_url && <a href={n.video_url} target="_blank" rel="noreferrer" className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2.5 text-[14px] font-bold text-[#0b1f3a]">{t("video")}</a>}
            <button type="button" onClick={onClose} className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2.5 text-[14px] font-semibold text-[#0b1f3a] hover:bg-slate-50">{t("gotIt")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function NoticeBar({ notices }: { notices: Notice[] }) {
  const t = useTranslations("notice");
  const [list, setList] = useState(notices);
  const [open, setOpen] = useState<Notice | null>(null);
  if (!list.length) return null;
  function close(id: string) {
    setList((l) => l.filter((n) => n.id !== id));
    fetch("/api/notices/dismiss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
  }
  const top = list.filter((n) => !n.placement || n.placement === "top").slice(0, 3);
  const corner = list.find((n) => n.placement === "corner");
  const popup = list.find((n) => n.placement === "popup");

  return (
    <>
      {top.length > 0 && (
        <div className="space-y-2 sm:px-6 sm:pt-3">
          {top.map((n) => {
            const look = lookOf(n);
            return (
              <div key={n.id} role="status" style={{ background: look.bg, color: look.ink }}
                className="flex h-14 items-center gap-2.5 px-3 sm:h-auto sm:min-h-[52px] sm:gap-3 sm:rounded-xl sm:px-4 sm:py-2.5">
                <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg" style={{ background: look.chip }}><Icon d={look.icon} /></span>
                {/* Celular: título + contador, el texto largo se lee con "Ver" */}
                <span className="min-w-0 flex-1 sm:hidden">
                  <b className="block truncate text-[13px]">{n.title}</b>
                  {n.countdown && n.expires_at ? <span className="block text-[12px]"><Clock until={n.expires_at} look={look} /></span>
                    : <span className="block truncate text-[12px]" style={{ color: look.sub }}>{n.body}</span>}
                </span>
                {/* Computadora: todo en una línea */}
                <span className="hidden min-w-0 flex-1 items-center gap-3 sm:flex">
                  <b className="whitespace-nowrap text-[14px]">{n.title}</b>
                  <span className="min-w-0 flex-1 truncate text-[13.5px]" style={{ color: look.sub }}>{n.body}</span>
                  {n.countdown && n.expires_at && <Clock until={n.expires_at} look={look} boxes />}
                </span>
                <button type="button" onClick={() => setOpen(n)} className="shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-extrabold sm:px-3.5 sm:py-2 sm:text-[13px]" style={{ background: look.accent, color: look.accentInk }}>
                  <span className="sm:hidden">{t("see")}</span><span className="hidden sm:inline">{n.cta_label || t("seeMore")}</span>
                </button>
                <button type="button" onClick={() => close(n.id)} aria-label={t("close")} className="shrink-0 rounded-lg p-1 opacity-70 hover:opacity-100"><X /></button>
              </div>
            );
          })}
        </div>
      )}

      {corner && !popup && (() => {
        const look = lookOf(corner);
        return (
          <div className="fixed bottom-24 right-3 z-[45] w-[290px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_16px_40px_rgba(11,31,58,0.18)] lg:bottom-5 lg:right-5">
            <div className="relative flex h-[84px] items-center justify-center" style={{ background: look.bg, color: look.ink }}>
              {corner.image_url
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={corner.image_url} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <Icon d={look.icon} size={30} />}
              <button type="button" onClick={() => close(corner.id)} aria-label={t("close")} className="absolute right-2 top-2 rounded-lg bg-white/80 p-1 text-slate-600 hover:bg-white"><X /></button>
            </div>
            <div className="p-3.5">
              <p className="text-[14px] font-bold text-[#0b1f3a]">{corner.title}</p>
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-[13px] text-[#475569]">{corner.body}</p>
              {corner.countdown && corner.expires_at && <div className="mt-2.5 text-[#0b1f3a]"><Clock until={corner.expires_at} look={{ ...look, chip: "#f1f4f6" }} boxes /></div>}
              <button type="button" onClick={() => setOpen(corner)} className="mt-2.5 rounded-lg px-3 py-1.5 text-[13px] font-bold" style={{ background: look.accent, color: look.accentInk }}>{corner.cta_label || t("seeMore")}</button>
            </div>
          </div>
        );
      })()}

      {popup && !open && <Detail n={popup} onClose={() => close(popup.id)} />}
      {open && <Detail n={open} onClose={() => setOpen(null)} />}
    </>
  );
}

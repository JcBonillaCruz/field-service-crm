"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

export type Notice = {
  id: string; title: string; body: string; tone: string;
  kind?: string | null; placement?: string | null; countdown?: boolean | null;
  cta_label?: string | null; cta_url?: string | null; video_url?: string | null; expires_at?: string | null;
};

// Paso 6.27 · Anuncios de BrightPro: banner arriba, tarjeta en la esquina o ventana una sola vez.
// Pueden traer contador, botón con enlace y video. Al cerrarlos ya no vuelven a salir.
const STYLE: Record<string, { tint: string; ink: string; line: string; badge: string }> = {
  notice: { tint: "#f5f8ff", ink: "#1e3a8a", line: "#d6e4ff", badge: "" },
  soon: { tint: "#f6f2fd", ink: "#5b3aa6", line: "#e2d8f6", badge: "soon" },
  offer: { tint: "#fff5ef", ink: "#b4501f", line: "#f6d6c4", badge: "offer" },
  update: { tint: "#f0faf7", ink: "#0b5d57", line: "#c7e6de", badge: "update" },
};
const toneStyle = (n: Notice) => n.kind && n.kind !== "notice" ? STYLE[n.kind] ?? STYLE.notice
  : n.tone === "warning" ? { tint: "#fffbeb", ink: "#92400e", line: "#fde68a", badge: "" } : n.tone === "success" ? { ...STYLE.update, badge: "" } : STYLE.notice;

function Countdown({ until, ink, boxes = false }: { until: string; ink: string; boxes?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);
  const ms = Math.max(0, new Date(until).getTime() - now);
  const parts = [`${Math.floor(ms / 86400000)}d`, `${String(Math.floor((ms % 86400000) / 3600000)).padStart(2, "0")}h`, `${String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0")}m`];
  return boxes
    ? <span className="flex gap-1.5">{parts.map((p) => <span key={p} className="rounded-md bg-slate-100 px-2 py-1 text-[13px] font-extrabold tabular-nums text-[#0b1f3a]">{p}</span>)}</span>
    : <span className="whitespace-nowrap font-extrabold tabular-nums" style={{ color: ink }}>{parts.join(" : ")}</span>;
}

const X = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>;
const Play = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" /></svg>;
const ext = (u: string) => !u.startsWith("/");

export default function NoticeBar({ notices }: { notices: Notice[] }) {
  const t = useTranslations("notice");
  const [list, setList] = useState(notices);
  if (!list.length) return null;
  function close(id: string) {
    setList((l) => l.filter((n) => n.id !== id));
    fetch("/api/notices/dismiss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
  }
  const top = list.filter((n) => !n.placement || n.placement === "top").slice(0, 3);
  const corner = list.find((n) => n.placement === "corner");
  const popup = list.find((n) => n.placement === "popup");
  const Cta = ({ n, cls }: { n: Notice; cls: string }) => n.cta_url
    ? <a href={n.cta_url} {...(ext(n.cta_url) ? { target: "_blank", rel: "noreferrer" } : {})} className={cls}>{n.cta_label || t("learnMore")} →</a> : null;
  const Video = ({ n, size = 36 }: { n: Notice; size?: number }) => n.video_url
    ? <a href={n.video_url} target="_blank" rel="noreferrer" aria-label={t("video")} className="flex items-center justify-center rounded-full bg-white shadow-md transition-transform hover:scale-110" style={{ width: size, height: size, color: toneStyle(n).ink }}><Play /></a> : null;

  return (
    <>
      {top.length > 0 && (
        <div className="space-y-2 px-3 pt-3 sm:px-6">
          {top.map((n) => {
            const s = toneStyle(n);
            return (
              <div key={n.id} className="flex items-start gap-3 rounded-xl border px-4 py-3" style={{ background: s.tint, borderColor: s.line, color: s.ink }}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></svg>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14.5px] font-semibold">
                    {s.badge && <span className="text-[11px] font-extrabold uppercase tracking-[0.08em]">{t(s.badge)}</span>}{n.title}
                    {n.countdown && n.expires_at && <Countdown until={n.expires_at} ink={s.ink} />}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-[14px] text-[#334155]">{n.body}</p>
                  {(n.cta_url || n.video_url) && (
                    <div className="mt-1.5 flex flex-wrap gap-3 text-[13.5px] font-bold">
                      <Cta n={n} cls="hover:underline" />
                      {n.video_url && <a href={n.video_url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 hover:underline"><Play />{t("video")}</a>}
                    </div>
                  )}
                </div>
                <button type="button" onClick={() => close(n.id)} aria-label={t("close")} className="rounded-lg p-1 opacity-60 hover:bg-white/60 hover:opacity-100"><X /></button>
              </div>
            );
          })}
        </div>
      )}

      {corner && !popup && (() => {
        const s = toneStyle(corner);
        return (
          <div className="fixed bottom-24 right-3 z-[45] w-[290px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border bg-white shadow-[0_16px_40px_rgba(11,31,58,0.18)] lg:bottom-5 lg:right-5" style={{ borderColor: s.line }}>
            <div className="relative flex h-[84px] items-center justify-center" style={{ background: s.tint }}>
              {s.badge && <span className="absolute left-3 top-2.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em]" style={{ color: s.ink }}>{t(s.badge)}</span>}
              <button type="button" onClick={() => close(corner.id)} aria-label={t("close")} className="absolute right-2 top-2 rounded-lg p-1 text-slate-500 hover:bg-white/70"><X /></button>
              <Video n={corner} />
            </div>
            <div className="p-3.5">
              <p className="text-[14px] font-bold text-[#0b1f3a]">{corner.title}</p>
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-[13px] text-[#475569]">{corner.body}</p>
              {corner.countdown && corner.expires_at && <div className="mt-2.5"><Countdown until={corner.expires_at} ink={s.ink} boxes /></div>}
              <Cta n={corner} cls="mt-2.5 inline-block text-[13.5px] font-bold hover:underline" />
            </div>
          </div>
        );
      })()}

      {popup && (() => {
        const s = toneStyle(popup);
        return (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0b1f3a]/35 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) close(popup.id); }}>
            <div className="w-full max-w-[420px] overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.3)]">
              <div className="relative flex h-[140px] items-center justify-center" style={{ background: s.tint }}>
                {s.badge && <span className="absolute left-4 top-3.5 text-[11px] font-extrabold uppercase tracking-[0.08em]" style={{ color: s.ink }}>{t(s.badge)}</span>}
                <button type="button" onClick={() => close(popup.id)} aria-label={t("close")} className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:bg-white/70"><X /></button>
                <Video n={popup} size={52} />
              </div>
              <div className="p-5">
                <p className="text-[18px] font-extrabold text-[#0b1f3a]">{popup.title}</p>
                <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-[#475569]">{popup.body}</p>
                {popup.countdown && popup.expires_at && <div className="mt-3"><Countdown until={popup.expires_at} ink={s.ink} boxes /></div>}
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {popup.cta_url && <a href={popup.cta_url} onClick={() => close(popup.id)} {...(ext(popup.cta_url) ? { target: "_blank", rel: "noreferrer" } : {})} className="rounded-xl bg-[#0f766e] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#0c5f59]">{popup.cta_label || t("learnMore")}</a>}
                  <button type="button" onClick={() => close(popup.id)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-[14px] font-semibold text-[#0b1f3a] hover:bg-slate-50">{t("gotIt")}</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

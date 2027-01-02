"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";

// =====================================================================
// Paso 10.8b · Aviso del panel de admin, igual a la burbuja de leads de la app:
// una burbuja redonda que late en la esquina de abajo; al tocarla se abre el mensajito;
// al tocar el mensajito te lleva directo a esa compañía, con su recuadro de ayuda latiendo.
// =====================================================================
type Item = { id: string; kind: "stripe" | "ticket" | "idea"; href: string; company: string; who: string | null; phone: string | null; at: string };
const SEEN = "bp-admin-help-seen";
const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) || "[]") as string[]; } catch { return []; } };

export default function AdminAlerts() {
  const t = useTranslations("adminAlerts");
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/alerts", { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.items) { const hide = seenIds(); setItems((j.items as Item[]).filter((x) => !hide.includes(x.id))); }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60000);
    const vis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  if (!items.length) return null;
  const top = items[0];
  const n = items.length;
  const mins = Math.max(0, Math.round((Date.now() - new Date(top.at).getTime()) / 60000));
  const ago = mins < 1 ? t("now") : mins < 60 ? t("min", { n: mins }) : mins < 1440 ? t("hrs", { n: Math.round(mins / 60) }) : t("days", { n: Math.round(mins / 1440) });
  const hide = () => {
    try { localStorage.setItem(SEEN, JSON.stringify(Array.from(new Set([...seenIds(), ...items.map((x) => x.id)])).slice(-200))); } catch { /* nada */ }
    setItems([]); setOpen(false);
  };
  const go = () => { setOpen(false); router.push(top.href); };

  return (
    <div className="fixed bottom-5 right-4 z-[80] flex items-end gap-3 lg:bottom-6 lg:right-6">
      {open && (
        <div role="status" className="relative mb-1 w-[264px] rounded-2xl border border-[#f3c9ad] bg-white p-3.5 pr-9 shadow-[0_14px_40px_rgba(15,40,60,0.18)] animate-[bp-pop-in_0.22s_ease-out]">
          <button type="button" onClick={() => setOpen(false)} aria-label={t("close")} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
          <button type="button" onClick={go} className="block w-full text-left">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-[#c2571f]">{t(top.kind === "stripe" ? "label" : top.kind)}</span>
            <span className="mt-0.5 block truncate text-[14px] font-semibold text-[#0b1f3a]">{top.company}</span>
            <span className="block truncate text-[12.5px] text-slate-500">{[top.who, ago].filter(Boolean).join(" · ")}</span>
            {n > 1 && <span className="mt-0.5 block text-[12px] font-semibold text-[#c2571f]">{t("more", { n: n - 1 })}</span>}
            <span className="mt-2 inline-block text-[12.5px] font-semibold text-[#0f766e]">{t("open")} →</span>
          </button>
        </div>
      )}
      <span className="relative">
        {!open && (
          <button type="button" onClick={hide} aria-label={t("close")} title={t("close")}
            className="absolute -left-1.5 -top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-slate-800">
            <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
        )}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-label={t("bubble", { n })} title={t("bubble", { n })}
          className="group relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#e8713a] text-white shadow-[0_10px_28px_rgba(232,113,58,0.45)] transition-transform hover:scale-105 active:scale-95">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#f29a6b] opacity-40" />
          <span className="absolute -inset-1.5 animate-[pulse_1.6s_ease-in-out_infinite] rounded-full border-2 border-[#e8713a]/50" />
          <span className="relative transition-transform group-hover:rotate-12"><AdminIcon name="bell" size={24} strokeWidth={2} /></span>
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-white px-1 text-[11.5px] font-bold text-[#c2571f] ring-2 ring-[#e8713a]">{n}</span>
        </button>
      </span>
    </div>
  );
}

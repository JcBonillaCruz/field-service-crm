"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";

// =====================================================================
// Paso 10.8 · Aviso flotante del panel de admin (como el aviso de pago de la app):
// cuando una compañía pide ayuda para conectar Stripe, sale abajo a la derecha, latiendo,
// y se queda hasta que lo atiendes o lo cierras (vuelve a salir si llega uno nuevo).
// =====================================================================
type Item = { id: string; company_id: string; company: string; who: string | null; phone: string | null; at: string };
const SEEN = "bp-admin-help-seen";

export default function AdminAlerts() {
  const t = useTranslations("adminAlerts");
  const [items, setItems] = useState<Item[]>([]);
  const [seen, setSeen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/alerts", { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.items) setItems(j.items as Item[]);
  }, []);

  useEffect(() => {
    try { setSeen(localStorage.getItem(SEEN)); } catch { /* sin almacenamiento */ }
    load();
    const id = setInterval(load, 30000);
    const vis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  const top = items[0];
  if (!top || top.id === seen) return null;
  const mins = Math.max(0, Math.round((Date.now() - new Date(top.at).getTime()) / 60000));
  const ago = mins < 1 ? t("now") : mins < 60 ? t("min", { n: mins }) : mins < 1440 ? t("hrs", { n: Math.round(mins / 60) }) : t("days", { n: Math.round(mins / 1440) });
  const close = () => { setSeen(top.id); try { localStorage.setItem(SEEN, top.id); } catch { /* nada */ } };

  return (
    <div role="status" className="fixed inset-x-3 bottom-4 z-[80] sm:inset-x-auto sm:right-5 sm:w-[360px]">
      <div className="relative overflow-hidden rounded-2xl border border-[#f3c9ad] bg-white p-3.5 shadow-[0_14px_40px_rgba(11,31,58,0.18)] animate-[bpPop_.2s_ease-out]">
        <span className="absolute inset-y-0 left-0 w-1 bg-[#e8713a]" />
        <div className="flex items-start gap-3 pl-1">
          <span className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fff1e8] text-[#e8713a]">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#e8713a]/25" />
            <AdminIcon name="bell" size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold leading-snug text-[#0b1f3a]">{t("title", { c: top.company })}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-slate-500">{[top.who, top.phone, ago].filter(Boolean).join(" · ")}</p>
            {items.length > 1 && <p className="mt-0.5 text-[12px] font-semibold text-[#c2571f]">{t("more", { n: items.length - 1 })}</p>}
            <div className="mt-2.5 flex gap-2">
              <Link href={`/admin/companies/${top.company_id}#stripe`} onClick={close} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#0c5f59]">{t("open")}</Link>
              {top.phone && <a href={`tel:${top.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] font-semibold text-[#0b1f3a]">{t("call")}</a>}
            </div>
          </div>
          <button type="button" onClick={close} aria-label={t("close")} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition-all hover:rotate-90 hover:bg-red-50 hover:text-red-600">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";
import AdminPushButton from "@/components/admin/AdminPushButton";

// =====================================================================
// Campanita del panel de admin (2 ene 2027), arriba a la derecha. Reemplaza la burbuja naranja de abajo.
// Cada aviso sale una vez: al tocarlo (o abrir ese ticket) ya no vuelve, salvo que la persona escriba otra vez.
// =====================================================================
type Item = { id: string; kind: "stripe" | "ticket" | "idea"; number?: number; href: string; company: string; text?: string | null; at: string };
export const ALERTS_EVENT = "bp-admin-alerts"; // se manda al atender algo, para que el número baje en el momento
const SEEN = "bp-admin-seen";
const seenMap = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(SEEN) || "{}") as Record<string, string>; } catch { return {}; } };
export function markSeen(id: string) {
  try {
    const all = Object.entries({ ...seenMap(), [id]: new Date().toISOString() }).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 300);
    localStorage.setItem(SEEN, JSON.stringify(Object.fromEntries(all)));
  } catch { /* sin memoria del navegador: el aviso se quita al contestar */ }
  window.dispatchEvent(new Event(ALERTS_EVENT));
}
const DOT = { stripe: "bg-[#fdeee6] text-[#c25a26]", ticket: "bg-[#e9f1fb] text-[#2f6db0]", idea: "bg-[#f3eefc] text-[#6d4bb8]" } as const;
const ICON = { stripe: "card", ticket: "message", idea: "sparkles" } as const;

export default function AdminBell() {
  const t = useTranslations("adminAlerts");
  const router = useRouter();
  const path = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/alerts", { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.items) { const seen = seenMap(); setItems((j.items as Item[]).filter((x) => !seen[x.id] || new Date(seen[x.id]) < new Date(x.at))); }
  }, []);
  useEffect(() => { load(); setOpen(false); }, [load, path]);
  useEffect(() => {
    const vis = () => { if (document.visibilityState === "visible") load(); };
    const id = setInterval(vis, 60000);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener(ALERTS_EVENT, load);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); window.removeEventListener(ALERTS_EVENT, load); };
  }, [load]);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc); };
  }, [open]);

  const n = items.length;
  const ago = (at: string) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));
    return m < 1 ? t("now") : m < 60 ? t("min", { n: m }) : m < 1440 ? t("hrs", { n: Math.round(m / 60) }) : t("days", { n: Math.round(m / 1440) });
  };
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={n ? t("bubble", { n }) : t("bell")} title={n ? t("bubble", { n }) : t("bell")}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${n ? "bg-[#0b1f3a] text-white hover:bg-[#152b4d]" : "text-[#334155] hover:bg-[#f1f3f5]"}`}>
        <AdminIcon name="bell" size={20} strokeWidth={2} />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-[#e11d48] px-1 text-[11px] font-bold text-white ring-2 ring-white">{n > 99 ? "99+" : n}</span>}
      </button>
      {/* Siempre montado: el botón de alertas del teléfono renueva su registro al abrir el panel */}
      <div className={`${open ? "" : "hidden"} fixed inset-x-3 top-[68px] z-40 rounded-2xl border border-[#e6e9ed] bg-white shadow-[0_18px_50px_rgba(11,31,58,0.18)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[380px]`}>
        <div className="flex items-center justify-between border-b border-[#eef1f4] px-4 py-3">
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("pending")}</h2>
          {n > 0 && <span className="text-[12.5px] text-[#5b6675]">{t("nPending", { n })}</span>}
        </div>
        {n === 0 ? <p className="px-4 py-8 text-center text-[13.5px] text-[#5b6675]">{t("none")}</p> : (
          <ul className="max-h-[min(420px,60vh)] divide-y divide-[#f1f3f5] overflow-y-auto overscroll-contain">
            {items.map((x) => (
              <li key={`${x.kind}-${x.id}`}>
                <button type="button" onClick={() => { setOpen(false); setItems((l) => l.filter((i) => i.id !== x.id)); markSeen(x.id); router.push(x.href); }} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#f7f9fa]">
                  <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${DOT[x.kind]}`}><AdminIcon name={ICON[x.kind]} size={17} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2"><b className="truncate text-[13.5px] text-[#0b1f3a]">{x.company}</b><span className="shrink-0 text-[11.5px] text-[#6b7583]">{ago(x.at)}</span></span>
                    <span className="block text-[12px] font-semibold text-[#5b6675]">{t(x.kind === "stripe" ? "label" : x.kind)}{x.number ? ` #${x.number}` : ""}</span>
                    {x.text && <span className="block truncate text-[12.5px] text-[#334155]">{x.text}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-[#eef1f4] px-4 py-2.5">
          <button type="button" onClick={() => { setOpen(false); router.push("/admin/support"); }} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("seeAll")}</button>
          <AdminPushButton />
        </div>
      </div>
    </div>
  );
}

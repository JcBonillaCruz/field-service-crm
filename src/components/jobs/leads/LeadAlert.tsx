"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { LEAD_SELECT, Lead } from "@/lib/booking";
import { playBeep } from "@/lib/beep";
import { useAgo } from "@/components/jobs/leads/LeadKit";

// =====================================================================
// Paso 9.3b · Aviso de lead nuevo: una burbuja abajo a la derecha que parpadea (como cuando llega un chat).
// Mientras haya leads en "Nuevo" la burbuja se queda latiendo. Cuando llega uno, sale una tarjetita al lado
// con el nombre y el servicio. Clic → abre ese lead en la bandeja de Leads.
// =====================================================================
// Paso 10.5l: lo visto se guarda en el aparato (antes solo en la pestaña) y al cerrar el aviso se pospone 2 horas:
// ni la tarjetita ni la burbuja vuelven a salir al cambiar de pantalla, salvo que llegue un lead NUEVO. Pasadas las 2 h, vuelve a recordar.
const SEEN = "bp_lead_seen";
const SNOOZE = "bp_lead_snooze";
const SNOOZE_MS = 2 * 60 * 60 * 1000;
const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) || "[]") as string[]; } catch { return []; } };
const markSeen = (ids: string[]) => { try { localStorage.setItem(SEEN, JSON.stringify(Array.from(new Set([...seenIds(), ...ids])).slice(-200))); } catch { /* sin almacenamiento */ } };
type Snooze = { until: number; ids: string[] };
const getSnooze = (co: string): Snooze | null => { try { const v = JSON.parse(localStorage.getItem(`${SNOOZE}:${co}`) || "null") as Snooze | null; return v && v.until > Date.now() ? v : null; } catch { return null; } };
const setSnooze = (co: string, ids: string[]) => { try { localStorage.setItem(`${SNOOZE}:${co}`, JSON.stringify({ until: Date.now() + SNOOZE_MS, ids })); } catch { /* sin almacenamiento */ } };

function BellArt() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden>
      <path d="M12 3.5a5.5 5.5 0 0 0-5.5 5.5v3.2c0 .8-.3 1.6-.8 2.2L4.8 15.6c-.6.7-.1 1.7.8 1.7h12.8c.9 0 1.4-1 .8-1.7l-.9-1.2a3.5 3.5 0 0 1-.8-2.2V9A5.5 5.5 0 0 0 12 3.5z" fill="currentColor" />
      <path d="M9.8 19.2a2.3 2.3 0 0 0 4.4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function LeadAlert({ companyId }: { companyId: string }) {
  const t = useTranslations("leads");
  const router = useRouter();
  const path = usePathname() || "";
  const ago = useAgo();
  const [list, setList] = useState<Lead[]>([]);
  const [card, setCard] = useState<Lead | null>(null);
  const known = useRef<Set<string> | null>(null);
  const [snoozed, setSnoozed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await createClient().from("leads").select(LEAD_SELECT).eq("company_id", companyId).eq("status", "new").order("created_at", { ascending: false }).limit(20);
    if (error) return;
    const rows = (data ?? []) as Lead[];
    const fresh = rows.filter((r) => !seenIds().includes(r.id));
    // Sonido solo cuando llega uno en vivo (no al entrar); la tarjetita sale con el más reciente que no se ha visto
    if (known.current && rows.some((r) => !known.current!.has(r.id))) playBeep(true);
    known.current = new Set(rows.map((r) => r.id));
    setList(rows);
    // Pospuesto: sigue escondido mientras no haya un lead que no estaba cuando se cerró
    const sz = getSnooze(companyId);
    setSnoozed(Boolean(sz && rows.every((r) => sz.ids.includes(r.id))));
    setCard((c) => (c && rows.some((r) => r.id === c.id) ? c : fresh[0] ?? null));
  }, [companyId]);

  useEffect(() => {
    load();
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(tm); tm = setTimeout(load, 400); };
    const ch = sb.channel(`leads-${companyId}`).on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `company_id=eq.${companyId}` }, again).subscribe();
    // también revisa si ya pasaron las 2 horas (solo con la pestaña a la vista; los leads nuevos llegan al instante por tiempo real)
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(); }, 120000);
    const onShow = () => { if (document.visibilityState === "visible") again(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearTimeout(tm); clearInterval(iv); sb.removeChannel(ch); document.removeEventListener("visibilitychange", onShow); };
  }, [companyId, load]);

  if (!list.length || snoozed || path.startsWith("/dashboard/jobs/leads") || path.startsWith("/dashboard/jobs/new") || path.startsWith("/dashboard/quotes/new")) return null;
  const open = (l?: Lead) => { markSeen(list.map((x) => x.id)); setCard(null); router.push(l ? `/dashboard/jobs/leads?lead=${l.id}` : "/dashboard/jobs/leads"); };
  const n = list.length;

  return (
    <div className="fixed bottom-24 right-4 z-[85] flex items-end gap-3 lg:bottom-6 lg:right-6">
      {card && (
        <div role="status" className="relative mb-1 w-[272px] rounded-2xl border border-slate-200 bg-white p-3.5 pr-9 shadow-[0_14px_40px_rgba(15,40,60,0.18)] animate-[bp-pop-in_0.22s_ease-out]">
          <button type="button" onClick={() => { markSeen(list.map((x) => x.id)); setSnooze(companyId, list.map((x) => x.id)); setCard(null); setSnoozed(true); }} aria-label={t("hide")} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
          <button type="button" onClick={() => open(card)} className="block w-full text-left">
            <span className="block text-[11.5px] font-bold uppercase tracking-wide text-[#0f766e]">{t("newLeadAlert")}</span>
            <span className="mt-0.5 block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{card.name}</span>
            <span className="block truncate text-[12.5px] text-slate-500">{[card.service, ago(card.created_at)].filter(Boolean).join(" · ")}</span>
            <span className="mt-2 inline-block text-[12.5px] font-semibold text-[#0f766e]">{t("openLead")} →</span>
          </button>
        </div>
      )}
      <span className="relative">
      {/* Paso 10.5l: X chiquita para esconder la burbuja 2 horas */}
      {!card && (
        <button type="button" onClick={() => { markSeen(list.map((x) => x.id)); setSnooze(companyId, list.map((x) => x.id)); setSnoozed(true); }} aria-label={t("hide")} title={t("hide")}
          className="absolute -left-1.5 -top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-slate-800">
          <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
      )}
      <button type="button" onClick={() => open(n === 1 ? list[0] : undefined)} aria-label={t("bubble", { n })} title={t("bubble", { n })}
        className="group relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#0f766e] text-white shadow-[0_10px_28px_rgba(15,118,110,0.45)] transition-transform hover:scale-105 active:scale-95">
        {/* Anillos que laten mientras haya leads sin atender */}
        <span className="absolute inset-0 animate-ping rounded-full bg-[#14a39a] opacity-40" />
        <span className="absolute -inset-1.5 animate-[pulse_1.6s_ease-in-out_infinite] rounded-full border-2 border-[#14a39a]/50" />
        <span className="relative transition-transform group-hover:rotate-12"><BellArt /></span>
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-white px-1 text-[11.5px] font-bold text-[#0f766e] ring-2 ring-[#0f766e]">{n}</span>
      </button>
      </span>
    </div>
  );
}

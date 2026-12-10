"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { playBeep } from "@/lib/beep";

// =====================================================================
// Paso 11.2 · "Este cliente pidió reagendar": ventana flotante arriba a la derecha (como la de leads),
// para dueño, gerente y oficina, en todas las pantallas. Sale mientras haya visitas con una fecha pedida por el cliente.
// Aceptar → mueve la visita a esa fecha, avisa al colaborador y le manda al cliente la confirmación.
// Llamar → abre el teléfono. Otra hora → abre el trabajo para escoger otra fecha.
// =====================================================================
export type ReschedRow = {
  id: string; starts_at: string | null; ends_at: string | null; arrival_window_min: number;
  requested_start: string | null; customer_reply_note: string | null; customer_reply_at: string | null;
  jobs: { id: string; number: string; title: string | null; customer_name: string; customer_phone: string | null; cancelled_at: string | null };
};
const HIDE = "bp_resched_hidden";
const hidden = (): string[] => { try { return JSON.parse(sessionStorage.getItem(HIDE) || "[]") as string[]; } catch { return []; } };
const hide = (k: string) => { try { sessionStorage.setItem(HIDE, JSON.stringify([...hidden(), k].slice(-100))); } catch { /* sin almacenamiento */ } };
const keyOf = (r: ReschedRow) => `${r.id}:${r.customer_reply_at ?? ""}`;

export function useWhen() {
  const loc = useLocale() === "es" ? "es-US" : "en-US";
  return (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const day = d.toLocaleDateString(loc, { weekday: "short", month: "short", day: "numeric" });
    return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${d.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" })}`;
  };
}

// Aceptar la fecha pedida (lo usan la ventana, la ficha del trabajo y Confirmaciones)
export async function acceptNewDate(visitId: string): Promise<{ ok: boolean; error?: string; emailed?: boolean }> {
  const r = await fetch("/api/jobs/reschedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId }) })
    .then(async (x) => ({ status: x.status, body: await x.json().catch(() => ({})) as { ok?: boolean; error?: string; customer?: { ok?: boolean } | null } }))
    .catch(() => null);
  if (!r) return { ok: false };
  if (r.body.ok) return { ok: true, emailed: Boolean(r.body.customer?.ok) };
  return { ok: false, error: r.body.error };
}

function CalArt() {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff4e6] text-[#c2410c]">
      <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3.5" y="5" width="17" height="15" rx="3" fill="#fff" /><path d="M3.5 10h17M8 3v4M16 3v4M9 15.5h6m0 0-2-2m2 2-2 2" />
      </svg>
    </span>
  );
}

export default function RescheduleAlert({ companyId }: { companyId: string }) {
  const t = useTranslations("resched");
  const router = useRouter();
  const when = useWhen();
  const [rows, setRows] = useState<ReschedRow[]>([]);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await createClient().from("job_visits")
      .select("id, starts_at, ends_at, arrival_window_min, requested_start, customer_reply_note, customer_reply_at, jobs!inner ( id, number, title, customer_name, customer_phone, cancelled_at )")
      .eq("company_id", companyId).eq("customer_reply", "reschedule").eq("status", "scheduled").order("customer_reply_at", { ascending: false }).limit(20);
    if (error) return; // sin el SQL del Paso 11
    const list = ((data ?? []) as unknown as ReschedRow[]).filter((r) => !r.jobs.cancelled_at && !hidden().includes(keyOf(r)));
    setRows(list);
    setI((n) => Math.min(n, Math.max(0, list.length - 1)));
  }, [companyId]);

  useEffect(() => {
    load();
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout>;
    // Sonido solo cuando llega una en vivo (no al entrar)
    const again = () => { clearTimeout(tm); tm = setTimeout(() => { load(); playBeep(true); }, 500); };
    const ch = sb.channel(`resched-${companyId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "job_visits", filter: `company_id=eq.${companyId}` }, (p) => {
        const n = p.new as { customer_reply?: string | null }, o = p.old as { customer_reply?: string | null };
        if (n.customer_reply === "reschedule" && o.customer_reply !== "reschedule") again(); else { clearTimeout(tm); tm = setTimeout(load, 500); }
      }).subscribe();
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(); }, 180000); // respaldo; lo normal llega por tiempo real
    return () => { clearTimeout(tm); clearInterval(iv); sb.removeChannel(ch); };
  }, [companyId, load]);

  const r = rows[i];
  if (!r && !msg) return null;

  async function accept() {
    if (!r) return;
    setBusy(true);
    const res = await acceptNewDate(r.id);
    setBusy(false);
    if (res.ok) {
      setMsg({ text: res.emailed ? t("acceptedMail") : t("accepted") });
      setRows((l) => l.filter((x) => x.id !== r.id));
      setTimeout(() => setMsg(null), 4000);
      router.refresh();
    } else setMsg({ text: res.error === "past" ? t("past") : res.error || t("error"), error: true });
  }
  const close = () => { if (r) { hide(keyOf(r)); setRows((l) => l.filter((x) => x.id !== r.id)); } setMsg(null); };

  return (
    <div className="fixed right-3 top-[4.25rem] z-[84] w-[min(330px,calc(100vw-1.5rem))] lg:right-6 lg:top-[4.75rem]">
      {r && (
        <div role="status" className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_40px_rgba(15,40,60,0.16)] animate-[bp-pop-in_0.22s_ease-out]">
          <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-[#ea8a3a]" />
          <button type="button" onClick={close} aria-label={t("hide")} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-transform hover:rotate-90 hover:bg-red-50 hover:text-red-600">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
          <div className="flex gap-3 pr-5">
            <CalArt />
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[#c2410c]">{t("title")}</p>
              <p className="truncate text-[15px] font-semibold text-[#0b1f3a]">{r.jobs.customer_name || r.jobs.number}</p>
              <p className="truncate text-[12.5px] text-slate-500">{[r.jobs.number, r.jobs.title].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <dl className="mt-3 space-y-1 rounded-xl bg-[#f8fafc] px-3 py-2.5 text-[13px]">
            <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-500">{t("now")}</dt><dd className="text-slate-500 line-through decoration-slate-300">{when(r.starts_at)}</dd></div>
            <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-500">{t("wants")}</dt><dd className="font-semibold text-[#0b1f3a]">{r.requested_start ? when(r.requested_start) : t("noDate")}</dd></div>
            {r.customer_reply_note && <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-500">{t("note")}</dt><dd className="min-w-0 flex-1 break-words italic text-slate-600">“{r.customer_reply_note}”</dd></div>}
          </dl>
          <div className="mt-3 flex items-center gap-2">
            {r.requested_start && (
              <button type="button" disabled={busy} onClick={accept} className="h-9 whitespace-nowrap rounded-lg bg-[#0f766e] px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-60">{busy ? "…" : t("accept")}</button>
            )}
            {r.jobs.customer_phone && <a href={`tel:${r.jobs.customer_phone}`} className="flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-200 px-3 text-[13.5px] font-semibold text-[#0b1f3a] hover:bg-slate-50">{t("call")}</a>}
            <Link prefetch={false} href={`/dashboard/jobs/${r.jobs.id}`} className="flex h-9 items-center whitespace-nowrap rounded-lg px-2 text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("other")}</Link>
          </div>
          {rows.length > 1 && (
            <div className="mt-2.5 flex items-center justify-end gap-1 text-[12px] text-slate-500">
              <button type="button" onClick={() => setI((n) => (n - 1 + rows.length) % rows.length)} aria-label={t("prev")} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-slate-100">‹</button>
              <span>{t("count", { n: i + 1, total: rows.length })}</span>
              <button type="button" onClick={() => setI((n) => (n + 1) % rows.length)} aria-label={t("next")} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-slate-100">›</button>
            </div>
          )}
        </div>
      )}
      {msg && <p role="alert" className={`mt-2 rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium shadow-lg ${msg.error ? "bg-red-50 text-red-700" : "bg-[#e7f6f1] text-[#0f766e]"}`}>{msg.text}</p>}
    </div>
  );
}

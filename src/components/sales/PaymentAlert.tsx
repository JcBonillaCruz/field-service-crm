"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { playBeep } from "@/lib/beep";
import { DollarArt } from "@/components/reports/PayBits";

// =====================================================================
// Paso 10h · Aviso de PAGO RECIBIDO: distinto al de leads (verde con $ arriba al centro, en todas las pantallas).
//   · "Entró un nuevo pago": el cliente pagó en línea con tarjeta (ya está registrado).
//   · "Un cliente dice que ya pagó": avisó que paga por Zelle, cheque o efectivo (hay que registrarlo al recibirlo).
// Se queda hasta que lo cierras o lo abres. Lo ya visto se recuerda en este navegador.
// =====================================================================
type Act = { id: string; entity_id: string; message: string; detail: string | null; created_at: string };
type Alert = { id: string; invoice: string; kind: "paid" | "promise"; amount: string; customer: string; number: string; how: string; at: string };
const KEY = "bp_pay_seen";
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]") as string[]; } catch { return []; } };
const markSeen = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(Array.from(new Set([...seen(), ...ids])).slice(-300))); } catch { /* sin almacenamiento */ } };

function parse(a: Act): Alert | null {
  const parts = (a.detail ?? "").split(" · ");
  const paid = /^(\$[\d,.]+) paid online by the customer/.exec(a.message);
  if (paid) return { id: a.id, invoice: a.entity_id, kind: "paid", amount: paid[1], number: parts[0] ?? "", customer: parts[1] ?? "", how: "card", at: a.created_at };
  const will = /^Customer will pay (\$[\d,.]+) by (\w+)/.exec(a.message);
  if (will) return { id: a.id, invoice: a.entity_id, kind: "promise", amount: will[1], number: parts[0] ?? "", customer: parts[1] ?? "", how: will[2].toLowerCase(), at: a.created_at };
  return null;
}

export default function PaymentAlert({ companyId }: { companyId: string }) {
  const t = useTranslations("payAlert");
  const tm = useTranslations("collections");
  const router = useRouter();
  const [list, setList] = useState<Alert[]>([]);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 2 * 864e5).toISOString();
    const { data, error } = await createClient().from("sales_activity").select("id, entity_id, message, detail, created_at")
      .eq("company_id", companyId).eq("actor_name", "Customer").gte("created_at", since)
      .or("message.ilike.%paid online by the customer%,message.ilike.Customer will pay%").order("created_at", { ascending: false }).limit(20);
    if (error) return;
    const rows = ((data ?? []) as Act[]).map(parse).filter(Boolean) as Alert[];
    const fresh = rows.filter((r) => !seen().includes(r.id));
    if (known.current && fresh.some((r) => !known.current!.has(r.id))) { playBeep(true); setTimeout(() => playBeep(true), 220); }
    known.current = new Set(rows.map((r) => r.id));
    setList(fresh);
  }, [companyId]);

  useEffect(() => {
    load();
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(tm); tm = setTimeout(load, 500); };
    const ch = sb.channel(`pay-${companyId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "sales_activity", filter: `company_id=eq.${companyId}` }, again).subscribe();
    const iv = setInterval(load, 20000);
    const onShow = () => { if (document.visibilityState === "visible") again(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearTimeout(tm); clearInterval(iv); sb.removeChannel(ch); document.removeEventListener("visibilitychange", onShow); };
  }, [companyId, load]);

  if (!list.length) return null;
  const a = list[0];
  const more = list.length - 1;
  const close = () => { markSeen([a.id]); setList((l) => l.slice(1)); };
  const closeAll = () => { markSeen(list.map((x) => x.id)); setList([]); };
  const open = () => { markSeen([a.id]); setList((l) => l.slice(1)); router.push(`/dashboard/invoices/${a.invoice}`); };
  const paid = a.kind === "paid";
  const howLabel = paid ? tm("m.OnlineCard") : tm(`m.${a.how}` as never);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[95] flex justify-center px-3 lg:top-4">
      <div role="alert" className={`pointer-events-auto relative w-full max-w-[400px] overflow-hidden rounded-2xl border bg-white shadow-[0_18px_50px_rgba(15,40,60,0.25)] animate-[bp-pop-in_0.25s_ease-out] ${paid ? "border-emerald-200" : "border-amber-200"}`}>
        <span className={`absolute inset-x-0 top-0 h-1 ${paid ? "bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500" : "bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500"}`} />
        <button type="button" onClick={close} aria-label={t("close")} className="absolute right-2 top-2.5 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <div className="flex items-center gap-3.5 p-4 pr-10">
          <span className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white ${paid ? "bg-emerald-600 shadow-[0_8px_22px_rgba(5,150,105,0.45)]" : "bg-amber-500 shadow-[0_8px_22px_rgba(245,158,11,0.45)]"}`}>
            <span className={`absolute inset-0 animate-ping rounded-full opacity-30 ${paid ? "bg-emerald-400" : "bg-amber-300"}`} />
            <DollarArt className="relative h-7 w-7" />
          </span>
          <div className="min-w-0">
            <p className={`text-[11.5px] font-bold uppercase tracking-wide ${paid ? "text-emerald-700" : "text-amber-700"}`}>{paid ? t("paid") : t("promise")}</p>
            <p className="text-[22px] font-bold leading-tight tabular-nums text-[#0b1f3a]">{a.amount}</p>
            <p className="truncate text-[13px] text-slate-600">{[a.customer, howLabel, a.number].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <p className="min-w-0 flex-1 truncate text-[12px] text-slate-500">{paid ? t("paidHint") : t("promiseHint")}</p>
          {more > 0 && <button type="button" onClick={closeAll} className="shrink-0 text-[12px] font-semibold text-slate-500 hover:text-slate-800">{t("closeAll", { n: more + 1 })}</button>}
          <button type="button" onClick={open} className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-semibold text-white ${paid ? "bg-emerald-600 hover:bg-emerald-700" : "bg-amber-500 hover:bg-amber-600"}`}>{paid ? t("open") : t("record")}</button>
        </div>
      </div>
    </div>
  );
}

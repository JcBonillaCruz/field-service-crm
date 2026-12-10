"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { playBeep } from "@/lib/beep";
import { CoinArt } from "@/components/reports/PayBits";

// =====================================================================
// Paso 10h · Aviso de PAGO RECIBIDO: distinto al de leads (verde con $ arriba al centro, en todas las pantallas).
//   · "Entró un nuevo pago": el cliente pagó en línea con tarjeta (ya está registrado).
//   · "Un cliente dice que ya pagó": avisó que paga por Zelle, cheque o efectivo (hay que registrarlo al recibirlo).
// Se queda hasta que lo cierras o lo abres. Paso 10.5i: lo visto se guarda en la base por usuario (tabla alert_seen),
// así al verlo en la computadora desaparece también en el celular (en vivo). El navegador guarda una copia por si falla.
// =====================================================================
type Act = { id: string; entity_id: string; message: string; detail: string | null; created_at: string };
type Alert = { id: string; invoice: string; kind: "paid" | "promise"; amount: string; customer: string; number: string; how: string; at: string };
const KEY = "bp_pay_seen";
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]") as string[]; } catch { return []; } };
const markLocal = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(Array.from(new Set([...seen(), ...ids])).slice(-300))); } catch { /* sin almacenamiento */ } };
const markSeen = (ids: string[]) => {
  markLocal(ids);
  const sb = createClient();
  sb.auth.getUser().then(({ data }) => {
    const uid = data.user?.id;
    if (uid && ids.length) sb.from("alert_seen").upsert(ids.map((alert_id) => ({ user_id: uid, alert_id })), { onConflict: "user_id,alert_id", ignoreDuplicates: true }).then(() => null, () => null);
  }, () => null);
};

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
    let rows = ((data ?? []) as Act[]).map(parse).filter(Boolean) as Alert[];
    // "Ya pagué" de una factura que ya quedó pagada: no se avisa (ya no hay nada que registrar)
    const promised = Array.from(new Set(rows.filter((r) => r.kind === "promise").map((r) => r.invoice)));
    if (promised.length) {
      const { data: docs } = await createClient().from("sales_docs").select("id, status").in("id", promised);
      const done = new Set((docs ?? []).filter((d) => d.status === "paid" || d.status === "void").map((d) => d.id as string));
      rows = rows.filter((r) => r.kind !== "promise" || !done.has(r.invoice));
    }
    // Vistos en cualquier aparato de este usuario
    let shared: string[] = [];
    if (rows.length) {
      const { data: sv } = await createClient().from("alert_seen").select("alert_id").in("alert_id", rows.map((r) => r.id));
      shared = ((sv ?? []) as { alert_id: string }[]).map((x) => x.alert_id);
      if (shared.length) markLocal(shared);
    }
    const fresh = rows.filter((r) => !seen().includes(r.id) && !shared.includes(r.id));
    if (known.current && fresh.some((r) => !known.current!.has(r.id))) { playBeep(true); setTimeout(() => playBeep(true), 220); }
    known.current = new Set(rows.map((r) => r.id));
    setList(fresh);
  }, [companyId]);

  useEffect(() => {
    load();
    const sb = createClient();
    let tm: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(tm); tm = setTimeout(load, 500); };
    const ch = sb.channel(`pay-${companyId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "sales_activity", filter: `company_id=eq.${companyId}` }, again)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "alert_seen" }, again) // lo cerró en otro aparato → se quita aquí
      .subscribe();
    // Velocidad (10 dic): el aviso llega al instante por tiempo real; la revisión de respaldo es cada 3 min y solo con la pestaña a la vista
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(); }, 180000);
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

  // Paso 10i: en la computadora abajo a la derecha (encima de la burbuja de leads).
  // Paso 10.5b: en el celular arriba, justo debajo de la barra superior (como las notificaciones del teléfono)
  return (
    <div className="fixed inset-x-3 top-[calc(4.25rem+env(safe-area-inset-top))] z-[86] mx-auto max-w-[420px] lg:inset-x-auto lg:bottom-24 lg:right-6 lg:top-auto lg:mx-0 lg:w-[300px]">
      <div role="alert" className={`relative overflow-hidden rounded-2xl border bg-white shadow-[0_14px_40px_rgba(15,40,60,0.2)] animate-[bp-pop-in_0.25s_ease-out] ${paid ? "border-emerald-200" : "border-amber-200"}`}>
        <button type="button" onClick={close} aria-label={t("close")} className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <button type="button" onClick={open} className="flex w-full items-center gap-3 p-3 pr-8 text-left">
          <span className="relative shrink-0">
            <span className={`absolute inset-0 animate-ping rounded-full opacity-25 ${paid ? "bg-emerald-400" : "bg-amber-300"}`} />
            <CoinArt size={40} tone={paid ? "green" : "amber"} />
          </span>
          <span className="min-w-0">
            <span className={`block text-[10.5px] font-bold uppercase tracking-wide ${paid ? "text-emerald-700" : "text-amber-700"}`}>{paid ? t("paid") : t("promise")}</span>
            <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{a.customer || a.number} · <span className="tabular-nums">{a.amount}</span></span>
            <span className="block truncate text-[11.5px] text-slate-500">{paid ? t("paidLine", { n: a.number }) : t("promiseLine", { how: howLabel, n: a.number })}</span>
          </span>
        </button>
        {more > 0 && <button type="button" onClick={closeAll} className="w-full border-t border-slate-100 py-1.5 text-[11.5px] font-semibold text-slate-500 hover:bg-slate-50">{t("closeAll", { n: more + 1 })}</button>}
      </div>
    </div>
  );
}

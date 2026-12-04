"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Toast } from "@/components/sales/SalesBits";
import { LeadView, Supply, SupplyCrew, SupplyDay, qtyFmt, supplyError } from "@/lib/crew-supplies";
import { KindChip, SuppliesArt, fld } from "./SupplyBits";
import { ReturnModal } from "./SupplyModals";

// =====================================================================
// Paso 7.6f · La encargada, desde su celular:
//   Mañana: ve lo que le entregó la oficina y confirma ("Sí, lo recibí") o avisa que no está completo.
//   Tarde: hace el regreso ella misma (bien · a lavar · se usó · dañado · falta). Sin costos.
// =====================================================================
export default function LeadSupplies({ view, supplies, today, needsSql }: { view: LeadView; supplies: Supply[]; today: string; needsSql: boolean }) {
  const t = useTranslations("supplies");
  const locale = useLocale();
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [ret, setRet] = useState<{ crew: SupplyCrew; day: SupplyDay } | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);
  const byId = new Map(supplies.map((s) => [s.id, s]));
  const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }) : "");
  const dateLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

  async function ack(day: SupplyDay, ok: boolean) {
    if (!ok && !note.trim()) return setToast(t("e.REASON_REQUIRED"));
    setBusy(true);
    const { error } = await createClient().rpc("supply_ack", { p_day: day.id, p_ok: ok, p_note: ok ? "" : note });
    setBusy(false);
    if (error) return setToast(t(`e.${supplyError(error).key}`, { hint: supplyError(error).hint }));
    setBad(null); setNote("");
    setToast(ok ? t("ackSaved") : t("ackSentBad"));
    router.refresh();
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] w-full max-w-[100vw] overflow-x-hidden bg-[#f4f6f8] px-3 pb-24 pt-4 sm:px-4 lg:px-6 lg:pt-6">
      <div className="flex items-center gap-3">
        <SuppliesArt size={38} />
        <div className="min-w-0">
          <h1 className="truncate text-[18px] font-semibold text-[#0b1f3a]">{t("leadTitle")}</h1>
          <p className="text-[13px] text-slate-500">{t("leadSub")}</p>
        </div>
      </div>
      {needsSql && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{t("e.sql")}</p>}
      {!needsSql && view.length === 0 && (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center text-[14px] text-slate-500">{t("notLead")}</div>
      )}

      {view.map(({ crew, days }) => {
        const todayDay = days.find((d) => d.day === today);
        return (
          <section key={crew.id} className="mt-4">
            <p className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-[#0b1f3a]">
              <span className="h-3 w-3 rounded-full" style={{ background: crew.color }} />{crew.name}
            </p>
            {!todayDay && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-[14px] font-medium text-[#0b1f3a]">{t("notHandedYet")}</p>
                {crew.supply_kit.length > 0 && (
                  <>
                    <p className="mt-2 text-[12.5px] font-semibold uppercase tracking-wide text-slate-400">{t("yourKit")}</p>
                    <ul className="mt-1 space-y-1">
                      {crew.supply_kit.map((k) => <li key={k.supply_id} className="flex justify-between text-[14px] text-slate-600"><span>{byId.get(k.supply_id)?.name ?? "—"}</span><span>{qtyFmt(k.qty)}</span></li>)}
                    </ul>
                  </>
                )}
              </div>
            )}
            <div className="space-y-3">
              {days.map((d) => {
                const late = d.day !== today && d.status === "out";
                return (
                  <div key={d.id} className={`overflow-hidden rounded-2xl border bg-white ${late ? "border-amber-300" : "border-slate-200"}`}>
                    <div className="flex items-start justify-between gap-2 px-4 pt-3.5">
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold capitalize text-[#0b1f3a]">{d.day === today ? t("today") : dateLabel(d.day)}</p>
                        <p className="text-[12.5px] text-slate-500">{t("handedBy", { time: time(d.out_at), name: d.out_by_name ?? "" })}</p>
                        {late && <p className="text-[12.5px] font-semibold text-amber-700">{t("lateReturn")}</p>}
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${d.status === "out" ? "bg-[#fff6e6] text-[#b45309]" : "bg-[#e7f8ee] text-[#15803d]"}`}>{t(`st.${d.status}`)}</span>
                    </div>
                    <ul className="mx-4 mt-3 divide-y divide-slate-100 rounded-xl bg-[#f7faf9] px-3 ring-1 ring-slate-100">
                      {d.lines.map((l) => {
                        const s = byId.get(l.supply_id);
                        return (
                          <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                            <span className="flex min-w-0 items-center gap-2"><span className="truncate text-[14.5px] text-[#0b1f3a]">{s?.name ?? "—"}</span>{s && <KindChip kind={s.kind} />}</span>
                            <span className="shrink-0 text-[15px] font-semibold text-[#0b1f3a]">{qtyFmt(Number(l.qty_out))}</span>
                          </li>
                        );
                      })}
                    </ul>
                    {d.out_note && <p className="mx-4 mt-2 text-[13px] text-slate-500">“{d.out_note}”</p>}

                    <div className="px-4 pb-4 pt-3">
                      {d.status === "out" && d.ack_ok == null && bad !== d.id && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" disabled={busy} onClick={() => ack(d, true)}
                            className="h-10 flex-1 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[14px] font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50">{t("ackYes")}</button>
                          <button type="button" onClick={() => { setBad(d.id); setNote(""); }}
                            className="h-10 flex-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-4 text-[14px] font-semibold text-red-600 active:scale-[0.98]">{t("ackNo")}</button>
                        </div>
                      )}
                      {bad === d.id && (
                        <div className="space-y-2">
                          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("ackNoPh")} className={fld} autoFocus />
                          <div className="flex gap-2">
                            <button type="button" onClick={() => setBad(null)} className="h-10 flex-1 rounded-lg border border-slate-200 bg-white text-[14px] font-semibold text-slate-600">{t("cancel")}</button>
                            <button type="button" disabled={busy || !note.trim()} onClick={() => ack(d, false)} className="h-10 flex-1 rounded-lg bg-red-600 text-[14px] font-semibold text-white disabled:opacity-50">{t("ackSend")}</button>
                          </div>
                        </div>
                      )}
                      {d.status === "out" && d.ack_ok === true && <p className="text-[13px] font-medium text-[#15803d]">{t("ackOk", { time: time(d.ack_at), name: d.ack_by_name ?? "" })}</p>}
                      {d.status === "out" && d.ack_ok === false && (
                        <div className="rounded-lg bg-[#fff8f8] px-3 py-2 ring-1 ring-red-100">
                          <p className="text-[13px] font-semibold text-red-600">{t("ackBadMine", { note: d.ack_note ?? "" })}</p>
                          <button type="button" disabled={busy} onClick={() => ack(d, true)} className="mt-1 text-[13px] font-semibold text-[#0f766e] hover:underline">{t("ackNowOk")}</button>
                        </div>
                      )}
                      {d.status === "out" && (
                        <button type="button" onClick={() => setRet({ crew, day: d })}
                          className="mt-3 h-11 w-full rounded-lg border border-[#9ad9cd] bg-[#f4fbf9] text-[14.5px] font-semibold text-[#0f766e] active:scale-[0.99]">{t("returnBtn")}</button>
                      )}
                      {d.status === "closed" && (
                        <p className="text-[13px] text-slate-500">{t("receivedBy", { time: time(d.in_at), name: d.in_by_name ?? "" })}
                          {d.lines.some((l) => Number(l.qty_damaged ?? 0) + Number(l.qty_missing ?? 0) > 0) && <span className="block font-semibold text-red-600">{t("leadIssues")}</span>}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {ret && <ReturnModal lead crew={ret.crew} day={ret.day} supplies={supplies} onClose={() => setRet(null)}
        onDone={(m) => { setRet(null); setToast(m); router.refresh(); }} onFail={setToast} />}
      <Toast text={toast} />
    </div>
  );
}

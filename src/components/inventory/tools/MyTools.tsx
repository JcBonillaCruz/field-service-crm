"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Toast } from "@/components/sales/SalesBits";
import { MyTools as MyToolsData, ToolEvent, WorkTool, toolError } from "@/lib/work-tools";
import { ConditionChip, ToolThumb, ToolsArt } from "./ToolBits";
import { ConditionModal, ConfirmModal, MoveModal } from "./ToolModals";
import { TimelineItem } from "./ToolDetail";

// =====================================================================
// Paso 7.6g · El colaborador, desde su celular:
//   Confirma en qué condición recibió cada herramienta (o avisa que no llegó así),
//   la pasa a otra persona de la app y reporta si falla. Nunca ve costos.
// =====================================================================
export default function MyTools({ companyId, userId, data, manager = false }: { companyId: string; userId: string; data: MyToolsData; manager?: boolean }) {
  const t = useTranslations("tools");
  const locale = useLocale();
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [dispute, setDispute] = useState<{ e: ToolEvent; name: string } | null>(null);
  const [pass, setPass] = useState<{ tool: WorkTool; to: "location" | "member" } | null>(null);
  const [report, setReport] = useState<WorkTool | null>(null);
  const [openHist, setOpenHist] = useState<string | null>(null);
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const byId = new Map(data.tools.map((x) => [x.id, x]));
  const pending = data.pending.filter((e) => byId.has(e.tool_id));
  const done = (m: string) => { setDispute(null); setPass(null); setReport(null); setToast(m); router.refresh(); };

  async function ok(e: ToolEvent) {
    setBusy(e.id);
    const { error } = await createClient().rpc("tool_confirm", { p_event: e.id, p_ok: true, p_condition: null, p_note: "" });
    setBusy(null);
    if (error) return setToast(t(`e.${toolError(error).key}`, { hint: "" }));
    done(t("confirmedOk"));
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] w-full max-w-[100vw] overflow-x-hidden bg-[#f4f6f8] px-3 pb-24 pt-4 sm:px-4 lg:px-6 lg:pt-6">
      <div className="flex items-center gap-3">
        <ToolsArt size={38} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[18px] font-semibold text-[#0b1f3a]">{t("myTitle")}</h1>
          <p className="text-[13px] text-slate-500">{t("mySub")}</p>
        </div>
        {/* Dueño / manager / oficina: también tienen la lista de toda la compañía */}
        {manager && <Link prefetch={false} href="/dashboard/inventory/tools" className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e]">{t("allTools")}</Link>}
      </div>
      {data.needsSql && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{t("e.sql")}</p>}

      {pending.length > 0 && (
        <section className="mt-4">
          <p className="mb-2 text-[14px] font-semibold text-[#b45309]">{t("toConfirm", { n: pending.length })}</p>
          <div className="space-y-3">
            {pending.map((e) => {
              const tool = byId.get(e.tool_id)!;
              return (
                <div key={e.id} className="overflow-hidden rounded-2xl border border-[#fcdca4] bg-white p-4">
                  <div className="flex items-center gap-3">
                    <ToolThumb tool={tool} size={48} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15.5px] font-semibold text-[#0b1f3a]">{tool.name}</p>
                      <p className="truncate text-[12.5px] text-slate-500">{t("gaveYou", { name: e.actor_name ?? "—", d: when(e.created_at) })}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[13.5px] text-slate-600">{t("theySaid")} <ConditionChip c={e.condition ?? "good"} small /></div>
                  {e.note && <p className="mt-1 text-[13.5px] italic text-slate-600">“{e.note}”</p>}
                  {e.photo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.photo_url} alt="" className="mt-2 h-20 w-20 rounded-lg object-cover ring-1 ring-slate-200" />
                  )}
                  <div className="mt-3 flex gap-2">
                    <button type="button" disabled={busy === e.id} onClick={() => ok(e)}
                      className="h-10 flex-1 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3 text-[14px] font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50">{t("yesReceived")}</button>
                    <button type="button" onClick={() => setDispute({ e, name: tool.name })}
                      className="h-10 flex-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 text-[14px] font-semibold text-red-600 active:scale-[0.98]">{t("notAsSaid")}</button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="mt-5">
        <p className="mb-2 text-[14px] font-semibold text-[#0b1f3a]">{t("withYou", { n: data.tools.length })}</p>
        {data.tools.length === 0 && !data.needsSql ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center text-[14px] text-slate-500">{t("myEmpty")}</div>
        ) : (
          <div className="space-y-2.5">
            {data.tools.map((x) => {
              const hist = data.events.filter((e) => e.tool_id === x.id);
              return (
                <div key={x.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-3">
                    <ToolThumb tool={x} size={46} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-[#0b1f3a]">{x.name}</p>
                      <p className="truncate text-[12.5px] text-slate-500">{[x.brand, x.model].filter(Boolean).join(" ") || x.category || t("sinceX", { d: when(x.since) })}</p>
                    </div>
                    <ConditionChip c={x.condition} small />
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setPass({ tool: x, to: "location" })}
                      className="h-9 flex-1 whitespace-nowrap rounded-lg bg-[#0b1f3a] text-[13.5px] font-semibold text-white shadow-sm active:scale-[0.98]">{t("giveBack")}</button>
                    <button type="button" onClick={() => setPass({ tool: x, to: "member" })}
                      className="h-9 flex-1 whitespace-nowrap rounded-lg border border-[#9ad9cd] bg-[#f4fbf9] text-[13.5px] font-semibold text-[#0f766e] active:scale-[0.98]">{t("pass")}</button>
                    <button type="button" onClick={() => setReport(x)}
                      className="h-9 flex-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 text-[13.5px] font-semibold text-slate-600 active:scale-[0.98]">{t("report")}</button>
                    {hist.length > 0 && (
                      <button type="button" onClick={() => setOpenHist(openHist === x.id ? null : x.id)} aria-expanded={openHist === x.id} aria-label={t("timeline")}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                        <svg viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${openHist === x.id ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                      </button>
                    )}
                  </div>
                  {openHist === x.id && (
                    <ol className="mt-3 border-t border-slate-100 pt-3">
                      {hist.slice(0, 8).map((e, i, arr) => <TimelineItem key={e.id} e={e} last={i === arr.length - 1} when={when} />)}
                    </ol>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {dispute && <ConfirmModal event={dispute.e} toolName={dispute.name} onClose={() => setDispute(null)} onFail={setToast} onDone={done} />}
      {pass && <MoveModal companyId={companyId} tool={pass.tool} locations={data.locations} team={data.team} holder meId={userId} startWith={pass.to} onClose={() => setPass(null)} onFail={setToast} onDone={done} />}
      {report && <ConditionModal companyId={companyId} tool={report} onClose={() => setReport(null)} onFail={setToast} onDone={done} />}
      <Toast text={toast} />
    </div>
  );
}

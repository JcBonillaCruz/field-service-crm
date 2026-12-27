"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { Toast } from "@/components/sales/SalesBits";
import { PageHead, card, pageWrap } from "@/components/inventory/PageBits";
import { ToolEvent, ToolLoc, ToolPerson, WorkTool, toolError, usdOrDash } from "@/lib/work-tools";
import { ConditionChip, ToolsArt, WhereIcon, useWhere } from "./ToolBits";
import { ArchiveModal, ConditionModal, ConfirmModal, MoveModal, ToolFormModal } from "./ToolModals";

// =====================================================================
// Paso 7.6g · Ficha de la herramienta: fotos, datos, quién la tiene ahora,
// dónde está guardada (pasillo · anaquel · casilla) y la línea de tiempo de todo lo que le pasó.
// =====================================================================
type Open = "edit" | "move" | "cond" | "archive" | "dispute" | null;

export default function ToolDetail({ companyId, userId, tool, events, locations, team, categories }: {
  companyId: string; userId: string; tool: WorkTool; events: ToolEvent[]; locations: ToolLoc[]; team: ToolPerson[]; categories: string[];
}) {
  const t = useTranslations("tools");
  const locale = useLocale();
  const router = useRouter();
  const where = useWhere();
  const [open, setOpen] = useState<Open>(null);
  const [photo, setPhoto] = useState(0);
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? "—";
  const w = where(tool, locName);
  const pendingEv = events.find((e) => e.confirm_status === "pending");
  const lastHand = events.find((e) => e.kind === "lent" || e.kind === "passed");
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const done = (m: string) => { setOpen(null); setToast(m); router.refresh(); };

  async function confirmMine() {
    if (!pendingEv) return;
    const { error } = await createClient().rpc("tool_confirm", { p_event: pendingEv.id, p_ok: true, p_condition: null, p_note: "" });
    if (error) return setToast(t(`e.${toolError(error).key}`, { hint: "" }));
    done(t("confirmedOk"));
  }

  async function restore() {
    if (!(await askConfirm({ title: t("restoreQ"), confirmLabel: t("restore") }))) return;
    const { error } = await createClient().rpc("tool_archive", { p_tool: tool.id, p_active: true, p_reason: "" });
    if (error) return setToast(t(`e.${toolError(error).key}`, { hint: "" }));
    done(t("restoredOk"));
  }

  const btn = "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-[14px] font-semibold text-slate-700 transition-all hover:-translate-y-0.5 hover:border-[#0f766e] hover:text-[#0f766e]";
  const info: [string, string | null][] = [
    [t("category"), tool.category], [t("brand"), tool.brand], [t("model"), tool.model], [t("serial"), tool.serial], [t("barcode"), tool.barcode],
    [t("purchaseDate"), tool.purchase_date ? day(tool.purchase_date) : null], [t("purchaseCost"), usdOrDash(tool.purchase_cost)],
  ];

  return (
    <div className={`${pageWrap} min-h-full bg-[#f4f6f8]`}>
      <PageHead back="/dashboard/inventory/tools" title={tool.name} subtitle={tool.is_active ? t("detailSub") : t("archivedSub", { reason: tool.archived_reason ?? "" })}>
        {tool.is_active ? (
          <>
            <button type="button" onClick={() => setOpen("move")} className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3.5 text-[14px] font-semibold text-white shadow-sm shadow-[#0b1f3a]/30 transition-all hover:-translate-y-0.5 hover:bg-[#152b4d]">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h13l-3-3M20 16H7l3 3" /></svg>{t("handOver")}
            </button>
            <button type="button" onClick={() => setOpen("cond")} className={btn} aria-label={t("changeCond")}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 6.5a4 4 0 0 0 5 5l-8.8 8.8a2.1 2.1 0 0 1-3-3zM14.5 6.5 17 4l3 3-2.5 2.5" /></svg>
              <span className="hidden sm:inline">{t("changeCond")}</span>
            </button>
            <button type="button" onClick={() => setOpen("edit")} className={btn} aria-label={t("edit")}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
              <span className="hidden sm:inline">{t("edit")}</span>
            </button>
            <button type="button" onClick={() => setOpen("archive")} className={`${btn} hover:border-red-200 hover:text-red-600`} aria-label={t("archive")}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16v3H4zM5.5 10v9h13v-9M10 14h4" /></svg>
            </button>
          </>
        ) : (
          <button type="button" onClick={restore} className={btn}>{t("restore")}</button>
        )}
      </PageHead>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-5">
          {/* Quién la tiene ahora */}
          <section className={`${card} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] font-semibold uppercase tracking-wide text-slate-400">{tool.holder_kind === "location" ? t("storedAt") : t("whoHasIt")}</p>
              <ConditionChip c={tool.condition} />
            </div>
            <div className="mt-2 flex items-center gap-3">
              <WhereIcon kind={w.icon} />
              <div className="min-w-0">
                <p className="truncate text-[17px] font-semibold text-[#0b1f3a]">{w.main}</p>
                {w.sub && <p className="truncate text-[13.5px] text-slate-500">{w.sub}</p>}
              </div>
            </div>
            {pendingEv && pendingEv.to_user_id !== userId && <p className="mt-3 rounded-lg bg-[#fff7ed] px-3 py-2 text-[13.5px] font-medium text-[#b45309]">{t("pendingDetail", { name: tool.holder_name ?? "—" })}</p>}
            {/* Paso 7.6g2: me la entregaron a mí → confirmo aquí mismo */}
            {pendingEv && pendingEv.to_user_id === userId && (
              <div className="mt-3 rounded-lg bg-[#fff7ed] px-3 py-2.5">
                <p className="text-[13.5px] font-semibold text-[#b45309]">{t("youMustConfirm")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={confirmMine} className="h-9 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3.5 text-[13.5px] font-semibold text-white">{t("yesReceived")}</button>
                  <button type="button" onClick={() => setOpen("dispute")} className="h-9 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3.5 text-[13.5px] font-semibold text-red-600">{t("notAsSaid")}</button>
                </div>
              </div>
            )}
            {!pendingEv && lastHand?.confirm_status === "ok" && lastHand.to_user_id === tool.holder_user_id && (
              <p className="mt-3 text-[13px] font-medium text-[#15803d]">{t("confirmedLine", { name: lastHand.confirmed_by_name ?? "", d: when(lastHand.confirmed_at ?? lastHand.created_at) })}</p>
            )}
            {!pendingEv && lastHand?.confirm_status === "disputed" && lastHand.to_user_id === tool.holder_user_id && (
              <p className="mt-3 rounded-lg bg-[#fff8f8] px-3 py-2 text-[13px] font-semibold text-red-600">{t("disputedLine", { name: lastHand.confirmed_by_name ?? "", note: lastHand.confirm_note ?? "" })}</p>
            )}
          </section>

          {/* Fotos y datos */}
          <section className={`${card} grid gap-4 p-4 md:grid-cols-[220px_minmax(0,1fr)]`}>
            <div>
              {tool.photos.length ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={tool.photos[Math.min(photo, tool.photos.length - 1)].url} alt={tool.name} className="aspect-square w-full rounded-xl object-cover ring-1 ring-slate-200" />
                  {tool.photos.length > 1 && (
                    <div className="mt-2 flex gap-2">
                      {tool.photos.map((p, i) => (
                        <button key={p.path} type="button" onClick={() => setPhoto(i)} className={`overflow-hidden rounded-lg ring-2 ${i === photo ? "ring-[#0f766e]" : "ring-transparent"}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.url} alt="" className="h-12 w-12 object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <button type="button" onClick={() => setOpen("edit")} className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-[#fafbfc] text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e]">
                  <ToolsArt size={48} />{t("addPhoto")}
                </button>
              )}
            </div>
            <div className="min-w-0">
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {info.map(([k, v]) => (
                  <div key={k} className="min-w-0"><dt className="text-[12px] text-slate-500">{k}</dt><dd className="truncate text-[14.5px] text-[#0b1f3a]">{v || "—"}</dd></div>
                ))}
              </dl>
              {tool.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-[#fafbfc] px-3 py-2 text-[14px] text-slate-700 ring-1 ring-slate-100">{tool.notes}</p>}
            </div>
          </section>
        </div>

        {/* Línea de tiempo */}
        <section className={`${card} h-fit overflow-hidden`}>
          <p className="border-b border-slate-100 px-4 py-3 text-[15px] font-semibold text-[#0b1f3a]">{t("timeline")}</p>
          <ol className="relative px-4 py-3">
            {events.map((e, i) => <TimelineItem key={e.id} e={e} last={i === events.length - 1} when={when} />)}
          </ol>
        </section>
      </div>

      {open === "edit" && <ToolFormModal companyId={companyId} tool={tool} locations={locations} categories={categories} onClose={() => setOpen(null)} onFail={setToast} onDone={(m) => done(m)} />}
      {open === "move" && <MoveModal companyId={companyId} tool={tool} locations={locations} team={team} onClose={() => setOpen(null)} onFail={setToast} onDone={done} />}
      {open === "cond" && <ConditionModal companyId={companyId} tool={tool} onClose={() => setOpen(null)} onFail={setToast} onDone={done} />}
      {open === "dispute" && pendingEv && <ConfirmModal event={pendingEv} toolName={tool.name} onClose={() => setOpen(null)} onFail={setToast} onDone={done} />}
      {open === "archive" && <ArchiveModal tool={tool} onClose={() => setOpen(null)} onFail={setToast} onDone={done} />}
      <Toast text={toast} />
    </div>
  );
}

const EV_META: Record<string, { color: string; icon: string }> = {
  created: { color: "#0f766e", icon: "M12 5v14M5 12h14" },
  edited: { color: "#64748b", icon: "M4 20h4L19 9l-4-4L4 16z" },
  lent: { color: "#2563eb", icon: "M4 8h13l-3-3M20 16H7l3 3" },
  passed: { color: "#2563eb", icon: "M4 8h13l-3-3M20 16H7l3 3" },
  stored: { color: "#0f766e", icon: "M3 10.5 12 4l9 6.5V20H3zM8 20v-6h8v6" },
  condition: { color: "#b45309", icon: "M14.5 6.5a4 4 0 0 0 5 5l-8.8 8.8a2.1 2.1 0 0 1-3-3z" },
  archived: { color: "#be123c", icon: "M4 7h16v3H4zM5.5 10v9h13v-9" },
  restored: { color: "#0f766e", icon: "M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" },
};

// Una línea de la historia (también la usa el colaborador)
export function TimelineItem({ e, last, when }: { e: ToolEvent; last: boolean; when: (iso: string) => string }) {
  const t = useTranslations("tools");
  const m = EV_META[e.kind] ?? EV_META.edited;
  const title = e.kind === "lent" || e.kind === "passed" ? t(`ev.${e.kind}`, { to: e.to_label ?? "—" })
    : e.kind === "stored" ? t("ev.stored", { to: e.to_label ?? "—" })
    : e.kind === "created" ? t("ev.created", { to: e.to_label ?? "—" })
    : e.kind === "condition" ? t("ev.condition") : t(`ev.${e.kind}`);
  return (
    <li className="relative flex gap-3 pb-4">
      {!last && <span className="absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-px bg-slate-200" />}
      <span className="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white" style={{ background: `${m.color}16`, color: m.color }}>
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={m.icon} /></svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold text-[#0b1f3a]">{title}</p>
        <p className="text-[12.5px] text-slate-500">{[e.actor_name, when(e.created_at)].filter(Boolean).join(" · ")}{(e.kind === "lent" || e.kind === "passed" || e.kind === "stored") && e.from_label ? ` · ${t("fromX", { x: e.from_label })}` : ""}</p>
        {e.condition && e.kind !== "edited" && e.kind !== "archived" && e.kind !== "restored" && <div className="mt-1"><ConditionChip c={e.condition} small /></div>}
        {e.note && <p className="mt-1 text-[13px] italic text-slate-600">“{e.note}”</p>}
        {e.photo_url && (
          <a href={e.photo_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.photo_url} alt="" className="h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200" />
          </a>
        )}
        {e.confirm_status === "pending" && <p className="mt-1 text-[12.5px] font-semibold text-[#b45309]">{t("waitingConfirm")}</p>}
        {e.confirm_status === "missed" && <p className="mt-1 text-[12.5px] text-slate-400">{t("missed")}</p>}
        {e.confirm_status === "ok" && <p className="mt-1 text-[12.5px] font-medium text-[#15803d]">{t("confirmedLine", { name: e.confirmed_by_name ?? "", d: e.confirmed_at ? when(e.confirmed_at) : "" })}</p>}
        {e.confirm_status === "disputed" && (
          <div className="mt-1 rounded-lg bg-[#fff8f8] px-2.5 py-1.5 ring-1 ring-red-100">
            <p className="text-[12.5px] font-semibold text-red-600">{t("disputedShort", { name: e.confirmed_by_name ?? "" })}</p>
            {e.confirm_condition && <div className="mt-0.5"><ConditionChip c={e.confirm_condition} small /></div>}
            {e.confirm_note && <p className="mt-0.5 text-[12.5px] italic text-slate-600">“{e.confirm_note}”</p>}
          </div>
        )}
      </div>
    </li>
  );
}

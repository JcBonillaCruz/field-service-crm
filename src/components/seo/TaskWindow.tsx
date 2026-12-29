"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm, confirmDelete } from "@/lib/confirm";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { STATUSES, STATUS_COLOR, SeoKind, SeoMember, SeoStatus, SeoTask } from "@/lib/seo";
import { withHttps } from "@/components/seo/Timer";
import { Dots, Icon, TickBox, kindOptions, sInput, sLabel, sLink, sPri, sSec, sSub } from "@/components/seo/SeoBits";

export type ClientName = { id: string; name: string; active: boolean };
export type TaskPreset = Partial<Pick<SeoTask, "client_id" | "status" | "kind" | "due" | "title" | "note">>;

// Paso M.5a · Una tarea: nueva o existente, siempre en ventana flotante
export default function TaskWindow({ companyId, task, preset, clients, team, today, onClose, onSaved }: {
  companyId: string; task: SeoTask | null; preset?: TaskPreset; clients: ClientName[]; team: SeoMember[]; today: string; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const t = useTranslations("seo");
  const tc = useTranslations("common");
  const alt = useLocale() === "es" ? "en" : "es"; // el otro idioma en que la puede leer el cliente
  const first = { title: task?.title ?? preset?.title ?? "", client_id: task?.client_id ?? preset?.client_id ?? (clients.length === 1 ? clients[0].id : ""), kind: (task?.kind ?? preset?.kind ?? "gbp") as SeoKind, qty: task?.qty ?? 1, due: task?.due ?? preset?.due ?? today,
    status: (task?.status ?? preset?.status ?? "todo") as SeoStatus, assignee: task?.assignee ?? "", approve: task?.approve ?? false, note: task?.note ?? preset?.note ?? "", sees: task?.sees ?? true, tr: task?.tr?.[alt] ?? "", url: task?.url ?? "" };
  const [v, setV] = useState(first);
  const [start] = useState(JSON.stringify(first));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const up = (x: Partial<typeof first>) => { setV((o) => ({ ...o, ...x })); setErr(""); };
  const dirty = JSON.stringify(v) !== start;
  const close = useCallback(async () => {
    if (busy) return;
    if (dirty && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), tone: "danger" }))) return;
    onClose();
  }, [busy, dirty, onClose, t]);
  async function save() {
    if (!v.title.trim()) return setErr(t("eTitle"));
    if (!v.client_id) return setErr(t("eClient"));
    if (!v.due) return setErr(t("eDue"));
    setBusy(true);
    const row = { title: v.title.trim(), kind: v.kind, qty: Math.max(1, v.qty), due: v.due, status: v.status, assignee: v.assignee || null, approve: v.approve, note: v.note.trim() || null,
      client_sees: v.sees || v.approve, tr: v.tr.trim() ? { ...task?.tr, [alt]: v.tr.trim() } : null, url: withHttps(v.url) || null };
    const sb = createClient();
    const { error } = task ? await sb.from("seo_tasks").update(row).eq("id", task.id) : await sb.from("seo_tasks").insert({ ...row, company_id: companyId, client_id: v.client_id });
    setBusy(false);
    if (error) return setErr(error.message.includes("url_check") ? t("tm.eUrl") : tc("cantSave"));
    onSaved(t("saved"));
  }
  async function remove() {
    if (!task || !(await confirmDelete({ title: t("delTaskQ", { name: task.title }) }))) return;
    setBusy(true);
    const { error } = await createClient().from("seo_tasks").delete().eq("id", task.id);
    setBusy(false);
    if (error) return setErr(tc("cantSave"));
    onSaved(t("deleted"));
  }
  return (
    <FloatModal open onClose={close} label={task ? t("task") : t("newTask")} width={640}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{task ? t("task") : t("newTask")}</h2>{task && <p className={`truncate ${sSub}`}>{task.client}{task.repeat_days ? ` · ${t("repeats", { n: task.repeat_days })}` : ""}</p>}</div><FloatClose onClick={close} label={tc("close")} /></div>
      <form id="seo-task" onSubmit={(e) => { e.preventDefault(); save(); }} className="bp-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[#0b1f3a]">
        <div><label htmlFor="st-title" className={sLabel}>{t("what")}</label><input id="st-title" value={v.title} maxLength={160} onChange={(e) => up({ title: e.target.value })} placeholder={t("whatPh")} className={sInput} autoComplete="off" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          {!task && <div className="sm:col-span-2"><label htmlFor="st-client" className={sLabel}>{t("client")}</label><SelectMenu id="st-client" value={v.client_id} ariaLabel={t("client")} placeholder={t("pickClient")} options={clients.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} onChange={(client_id) => up({ client_id })} /></div>}
          <div><label htmlFor="st-kind" className={sLabel}>{t("area")}</label><SelectMenu id="st-kind" value={v.kind} ariaLabel={t("area")} options={kindOptions(t)} onChange={(k) => up({ kind: k as SeoKind })} /></div>
          <div><label htmlFor="st-due" className={sLabel}>{t("due")}</label><DatePicker id="st-due" value={v.due} onChange={(due) => up({ due })} /></div>
          <div><label htmlFor="st-who" className={sLabel}>{t("who")}</label><SelectMenu id="st-who" value={v.assignee} ariaLabel={t("who")} options={[{ value: "", label: t("nobody") }, ...team.map((m) => ({ value: m.user_id, label: m.full_name }))]} onChange={(assignee) => up({ assignee })} /></div>
          <div><label htmlFor="st-qty" className={sLabel}>{t("qty")}</label><input id="st-qty" inputMode="numeric" value={v.qty || ""} onChange={(e) => up({ qty: Math.min(500, Number(e.target.value.replace(/\D/g, ""))) })} className={`${sInput} !w-24 font-bold tabular-nums`} /></div>
        </div>
        <div><p className={sLabel}>{t("stateCol")}</p><Dots label={t("stateCol")} value={v.status} options={STATUSES.map((s) => ({ value: s, label: t(`st.${s}`), color: STATUS_COLOR[s] }))} onChange={(status) => up({ status })} /></div>
        <div className="flex items-center gap-3.5 pl-0.5"><TickBox on={v.approve} label={t("approve")} onClick={() => up({ approve: !v.approve })} /><button type="button" tabIndex={-1} onClick={() => up({ approve: !v.approve })} className="text-left text-[14px] font-medium">{t("approve")}</button>{task && v.approve && v.status !== "done" && !dirty && <Link prefetch={false} href={`/dashboard/marketing/messages?client=${task.client_id}&ask=${task.id}`} className={`ml-auto ${sLink}`}>{t("msg.askYes")}</Link>}</div>
        <div className="flex items-start gap-3.5 pl-0.5"><span className="mt-0.5"><TickBox on={v.sees || v.approve} disabled={v.approve} label={t("sees")} onClick={() => up({ sees: !v.sees })} /></span><button type="button" tabIndex={-1} disabled={v.approve} onClick={() => up({ sees: !v.sees })} className="text-left text-[14px] font-medium">{t("sees")}<span className={`block font-normal ${sSub}`}>{t("seesS")}</span></button></div>
        {(v.sees || v.approve) && <div><label htmlFor="st-tr" className={sLabel}>{t(`tr.${alt}`)}</label><input id="st-tr" value={v.tr} maxLength={160} onChange={(e) => up({ tr: e.target.value })} placeholder={t("tr.ph")} className={sInput} autoComplete="off" /></div>}
        {(v.sees || v.approve) && (v.status === "done" || v.url) && <div><label htmlFor="st-url" className={sLabel}>{t("url")}</label><input id="st-url" inputMode="url" autoCapitalize="none" value={v.url} maxLength={800} onChange={(e) => up({ url: e.target.value })} placeholder="https://" className={sInput} autoComplete="off" /><p className={`mt-1.5 ${sSub}`}>{t("urlHint")}</p></div>}
        <div><label htmlFor="st-note" className={sLabel}>{t("note")}</label><textarea id="st-note" rows={3} maxLength={2000} value={v.note} onChange={(e) => up({ note: e.target.value })} placeholder={t("notePh")} className={`${sInput} !h-auto resize-y py-2.5 font-normal`} /></div>
      </form>
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {err && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
        {task && <button type="button" onClick={remove} disabled={busy} aria-label={tc("delete")} className="flex h-10 w-10 items-center justify-center rounded-[11px] text-[#b91c30] transition-colors hover:bg-[#fdeef0]"><Icon n="trash" size={19} /></button>}
        <span className="flex-1 max-sm:hidden" />
        <button type="button" onClick={close} disabled={busy} className={`${sSec} max-sm:flex-1`}>{tc("cancel")}</button>
        <button type="submit" form="seo-task" disabled={busy} className={`${sPri} max-sm:flex-[1.5]`}>{busy ? tc("saving") : tc("save")}</button>
      </div>
    </FloatModal>
  );
}

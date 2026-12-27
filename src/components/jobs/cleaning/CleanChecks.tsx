"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useFmt, useJobError } from "@/i18n/useFmt";
import { askConfirm } from "@/lib/confirm";
import { compressPhoto } from "@/lib/photo-compress";
import { removeJobFiles, signJobFiles, uploadJobFile } from "@/lib/job-storage";
import { CameraArt, GalleryArt } from "@/components/jobs/FileArt";
import SelectMenu from "@/components/ui/SelectMenu";
import { inputClass } from "@/components/customers/ui";

// =====================================================================
// Paso 7.5 · Checklists del trabajo (solo módulo Limpieza)
//  1. Revisión al llegar: "Todo bien" o "Encontré algo" (cuarto, nota y fotos) — protege a la empresa.
//  2. Checklist por cuarto: los puntos se agrupan por cuarto ("Cocina: …") y cada uno dice quién y a qué hora.
//  3. Revisión final de la encargada (o la oficina) antes de que el cliente revise.
//  4. Firma del cliente (opcional).
// Todo lo guarda la base con quién lo hizo y cuándo. Las empresas que no son de limpieza no ven nada de esto.
// =====================================================================

export type CheckItem = { id: string; label: string; is_required: boolean; done: boolean; done_by_name: string | null; done_at?: string | null };
type Issue = { id: string; area: string; note: string; photos: string[]; created_by: string | null; created_by_name: string | null; created_at: string };
type Review = {
  arrival_status: "ok" | "issues" | null; arrival_at: string | null; arrival_by_name: string | null;
  final_at: string | null; final_by_name: string | null; final_note: string | null;
  sign_name: string | null; sign_path: string | null; sign_at: string | null; sign_by_name: string | null;
};
export type CleanData = { enabled: boolean; locked?: boolean; can_manage?: boolean; can_final?: boolean; me?: string; missing?: number; review?: Review | null; issues?: Issue[] };

export function useCleanReview(jobId: string, visitId: string | null | undefined) {
  const [data, setData] = useState<CleanData | null>(null);
  const reload = useCallback(async () => {
    const { data: d, error } = await createClient().rpc("clean_review_get", { p_job: jobId, p_visit: visitId ?? null });
    setData(error || !d ? { enabled: false } : (d as CleanData));
  }, [jobId, visitId]);
  useEffect(() => { reload(); }, [reload]);
  return { data, reload };
}

const AREAS = ["kitchen", "bathroom", "bedroom", "living", "floors", "entrance", "other"] as const;
const card = "rounded-2xl border border-slate-200 bg-white";
const Icon = ({ d, className = "h-4 w-4" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const CHECK = "m5 12.5 4.5 4.5L19 7";

// Número del paso dentro de un circulito: verde con palomita cuando ya quedó
function StepDot({ n, done }: { n: number; done: boolean }) {
  return (
    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold transition-colors ${done ? "bg-[#0f766e] text-white" : "bg-[#e9f7f4] text-[#0f766e]"}`}>
      {done ? <Icon d={CHECK} className="h-4 w-4" /> : n}
    </span>
  );
}

// ---------------------------------------------------------------------
// 1 · Revisión al llegar
// ---------------------------------------------------------------------
export function ArrivalCard({ jobId, companyId, visitId, data, reload, readOnly, onToast, variant = "tech" }: {
  jobId: string; companyId: string; visitId: string | null | undefined; data: CleanData; reload: () => void;
  readOnly?: boolean; onToast?: (m: string) => void; variant?: "tech" | "office";
}) {
  const t = useTranslations("cleanChecks");
  const fmt = useFmt();
  const jobErr = useJobError();
  const r = data.review, issues = data.issues ?? [];
  const locked = readOnly || data.locked;
  const [editing, setEditing] = useState<{ id: string | null; area: string; note: string; photos: string[] } | null>(null);
  const [busy, setBusy] = useState("");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [view, setView] = useState<string | null>(null);
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);

  const allPaths = useMemo(() => [...issues.flatMap((i) => i.photos), ...(editing?.photos ?? [])], [issues, editing]);
  useEffect(() => {
    const need = allPaths.filter((p) => !urls[p]);
    if (need.length) signJobFiles(jobId, need).then((m) => setUrls((u) => ({ ...u, ...m })));
  }, [allPaths, jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  const areaLabel = (a: string) => ((AREAS as readonly string[]).includes(a) ? t(`area.${a}`) : a);
  const done = Boolean(r?.arrival_status);

  async function setStatus(s: "ok" | null) {
    setBusy("status");
    const { error } = await createClient().rpc("clean_arrival_set", { p_job: jobId, p_visit: visitId ?? null, p_status: s });
    setBusy("");
    if (error) return onToast?.(jobErr(error));
    if (s) onToast?.(t("arrivalSaved"));
    reload();
  }
  async function addPhotos(files: FileList | null) {
    if (!files?.length || !editing) return;
    setBusy("photo");
    const got: string[] = [];
    for (const f of Array.from(files).slice(0, 6)) {
      try {
        const c = await compressPhoto(f);
        const up = await uploadJobFile({ companyId, jobId, body: c.blob, ext: c.ext, mime: c.mime });
        if ("error" in up) { onToast?.(t("photoFail", { why: up.error })); continue; }
        got.push(up.path);
      } catch (e) { onToast?.((e as Error).message); }
    }
    setBusy("");
    setEditing((x) => x && { ...x, photos: [...x.photos, ...got] });
  }
  async function save() {
    if (!editing) return;
    if (!editing.note.trim() && !editing.photos.length) return onToast?.(t("needNoteOrPhoto"));
    setBusy("save");
    const { error } = await createClient().rpc("clean_issue_save", {
      p_job: jobId, p_visit: visitId ?? null, p_id: editing.id, p_area: editing.area, p_note: editing.note, p_photos: editing.photos,
    });
    setBusy("");
    if (error) return onToast?.(jobErr(error));
    // Fotos que se quitaron al editar: se borran del almacenamiento
    const before = issues.find((i) => i.id === editing.id)?.photos ?? [];
    const gone = before.filter((p) => !editing.photos.includes(p));
    if (gone.length) removeJobFiles(jobId, gone);
    setEditing(null); onToast?.(t("issueSaved")); reload();
  }
  async function cancelEdit() {
    if (editing) {
      const before = issues.find((i) => i.id === editing.id)?.photos ?? [];
      const fresh = editing.photos.filter((p) => !before.includes(p));
      if (fresh.length) removeJobFiles(jobId, fresh);
    }
    setEditing(null);
  }
  async function remove(i: Issue) {
    if (!(await askConfirm({ title: t("removeIssueQ"), message: t("removeIssueBody"), confirmLabel: t("remove"), tone: "danger" }))) return;
    setBusy(i.id);
    const { data: photos, error } = await createClient().rpc("clean_issue_remove", { p_id: i.id });
    setBusy("");
    if (error) return onToast?.(jobErr(error));
    if (Array.isArray(photos) && photos.length) removeJobFiles(jobId, photos as string[]);
    reload();
  }
  const canEditIssue = (i: Issue) => !locked && (data.can_manage || i.created_by === data.me);

  return (
    <section className={`${card} mt-3 ${variant === "office" ? "p-5" : "px-4 py-3"}`}>
      <div className="flex items-start gap-3">
        <StepDot n={1} done={done} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("arrivalTitle")}</h3>
          <p className="text-[12.5px] text-slate-500">
            {done ? t(r?.arrival_status === "ok" ? "arrivalOkBy" : "arrivalIssuesBy", { name: r?.arrival_by_name ?? "", when: r?.arrival_at ? fmt.dateTime(new Date(r.arrival_at)) : "" }) : t("arrivalHint")}
          </p>
        </div>
        {done && r?.arrival_status === "ok" && <span className="shrink-0 rounded-full bg-[#e9f7f4] px-2.5 py-0.5 text-[12px] font-semibold text-[#0f766e]">{t("allGood")}</span>}
        {issues.length > 0 && <span className="shrink-0 rounded-full bg-[#fff4ec] px-2.5 py-0.5 text-[12px] font-semibold text-[#c2410c]">{t("issuesCount", { count: issues.length })}</span>}
      </div>

      {/* Lo que encontraron al llegar */}
      {issues.length > 0 && (
        <ul className="mt-3 space-y-2">
          {issues.map((i) => (
            <li key={i.id} className="rounded-xl border border-[#fde3cf] bg-[#fffaf6] px-3 py-2.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  {i.area && <p className="text-[13px] font-semibold text-[#c2410c]">{areaLabel(i.area)}</p>}
                  {i.note && <p className="whitespace-pre-line text-[14px] text-[#0b1f3a]">{i.note}</p>}
                  <p className="mt-0.5 text-[11.5px] text-slate-400">{i.created_by_name} · {fmt.dateTime(new Date(i.created_at))}</p>
                </div>
                {canEditIssue(i) && (
                  <span className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => setEditing({ id: i.id, area: i.area, note: i.note, photos: [...i.photos] })} aria-label={t("edit")}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white hover:text-[#0f766e]">
                      <Icon d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></button>
                    <button type="button" onClick={() => remove(i)} disabled={busy === i.id} aria-label={t("remove")}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                      <Icon d="M6 7h12M10 7V5h4v2M8 7l.7 12h6.6L16 7" /></button>
                  </span>
                )}
              </div>
              {i.photos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {i.photos.map((p) => (
                    <button key={p} type="button" onClick={() => urls[p] && setView(urls[p])} className="h-16 w-16 overflow-hidden rounded-lg bg-slate-100">
                      {urls[p] && <img src={urls[p]} alt="" className="h-full w-full object-cover" />}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Reportar algo (nuevo o editar) */}
      {editing && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <p className="text-[12.5px] font-semibold text-slate-500">{t("where")}</p>
          <div className="mt-1">
            <SelectMenu value={editing.area || "other"} ariaLabel={t("where")}
              options={AREAS.map((a) => ({ value: a, label: t(`area.${a}`) }))} onChange={(v) => setEditing((x) => x && { ...x, area: v })} />
          </div>
          <p className="mt-3 text-[12.5px] font-semibold text-slate-500">{t("whatFound")}</p>
          <textarea value={editing.note} onChange={(e) => setEditing((x) => x && { ...x, note: e.target.value })} rows={2} placeholder={t("notePh")}
            className={`${inputClass} mt-1 h-auto py-2`} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {editing.photos.map((p) => (
              <span key={p} className="relative h-16 w-16 overflow-hidden rounded-lg bg-slate-100">
                {urls[p] && <img src={urls[p]} alt="" className="h-full w-full object-cover" />}
                <button type="button" onClick={() => setEditing((x) => x && { ...x, photos: x.photos.filter((y) => y !== p) })} aria-label={t("remove")}
                  className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-red-600 shadow transition-transform hover:rotate-90">
                  <Icon d="M6 6l12 12M18 6 6 18" className="h-3 w-3" /></button>
              </span>
            ))}
            <button type="button" onClick={() => cam.current?.click()} disabled={busy === "photo"} className="group flex flex-col items-center px-1 disabled:opacity-50">
              <CameraArt size={42} /><span className="mt-0.5 text-[10.5px] font-semibold text-[#0f766e]">{t("camera")}</span></button>
            <button type="button" onClick={() => gal.current?.click()} disabled={busy === "photo"} className="group flex flex-col items-center px-1 disabled:opacity-50">
              <GalleryArt size={42} /><span className="mt-0.5 text-[10.5px] font-semibold text-[#0f766e]">{t("gallery")}</span></button>
            {busy === "photo" && <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#0f766e] border-t-transparent" />}
            <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            <input ref={gal} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={cancelEdit} className="h-9 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-slate-600">{t("cancel")}</button>
            <button type="button" onClick={save} disabled={busy === "save" || busy === "photo"}
              className="h-9 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60">{t("save")}</button>
          </div>
        </div>
      )}

      {/* Botones */}
      {!locked && !editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!done && (
            <button type="button" onClick={() => setStatus("ok")} disabled={busy === "status"}
              className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#152b4d] active:scale-95 disabled:opacity-60">
              <Icon d={CHECK} />{t("allGoodBtn")}</button>
          )}
          <button type="button" onClick={() => setEditing({ id: null, area: "other", note: "", photos: [] })}
            className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#fdba8c] bg-white px-3.5 text-[13.5px] font-semibold text-[#c2410c] transition-colors hover:bg-[#fff4ec] active:scale-95">
            <Icon d="M12 9v4M12 17h.01M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />{t(issues.length ? "reportMore" : "reportBtn")}</button>
          {done && r?.arrival_status === "ok" && (
            <button type="button" onClick={() => setStatus(null)} disabled={busy === "status"} className="h-9 whitespace-nowrap px-2 text-[13px] font-semibold text-slate-500 hover:text-[#0f766e]">{t("undo")}</button>
          )}
        </div>
      )}

      {view && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4" onClick={() => setView(null)}>
          <img src={view} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------
// 2 · Checklist por cuarto ("Cocina: estufa" → cuarto "Cocina", punto "estufa")
// ---------------------------------------------------------------------
function groupByRoom(items: CheckItem[]) {
  const groups: { room: string; items: (CheckItem & { short: string })[] }[] = [];
  for (const c of items) {
    const m = /^([^:]{2,40}):\s*(.+)$/.exec(c.label);
    const room = m ? m[1].trim() : "";
    const short = m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : c.label;
    let g = groups.find((x) => x.room === room);
    if (!g) { g = { room, items: [] }; groups.push(g); }
    g.items.push({ ...c, short });
  }
  return groups;
}

export function RoomChecklist({ items, readOnly, onToggle, variant = "tech" }: {
  items: CheckItem[]; readOnly?: boolean; onToggle?: (c: CheckItem) => void; variant?: "tech" | "office";
}) {
  const t = useTranslations("cleanChecks");
  const fmt = useFmt();
  const groups = useMemo(() => groupByRoom(items), [items]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (!items.length) return null;
  const missing = items.filter((c) => c.is_required && !c.done).length;
  const doneAll = items.filter((c) => c.done).length;

  return (
    <section className={`${card} mt-3 ${variant === "office" ? "p-5" : "px-4 py-3"}`}>
      <div className="flex items-start gap-3">
        <StepDot n={2} done={missing === 0} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("roomsTitle")}</h3>
          <p className="text-[12.5px] text-slate-500">{t("roomsHint")}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${missing ? "bg-[#fff1f2] text-[#be123c]" : "bg-[#e9f7f4] text-[#0f766e]"}`}>{doneAll}/{items.length}</span>
      </div>
      <div className="mt-3 space-y-2">
        {groups.map((g) => {
          const gd = g.items.filter((c) => c.done).length, complete = gd === g.items.length;
          const isOpen = open[g.room] ?? !complete;
          return (
            <div key={g.room || "-"} className={`overflow-hidden rounded-xl border transition-colors ${complete ? "border-slate-200 bg-[#f7faf9]" : "border-slate-200 bg-white"}`}>
              <button type="button" onClick={() => setOpen((o) => ({ ...o, [g.room]: !isOpen }))} aria-expanded={isOpen}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
                <span className={`h-2 w-2 shrink-0 rounded-full ${complete ? "bg-[#0f766e]" : gd ? "bg-[#f59e0b]" : "bg-slate-300"}`} />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[#0b1f3a]">{g.room || t("general")}</span>
                <span className="text-[12px] font-semibold tabular-nums text-slate-500">{gd}/{g.items.length}</span>
                <Icon d="m6 9 6 6 6-6" className={`h-4 w-4 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
              </button>
              {isOpen && (
                <ul className="divide-y divide-slate-100 border-t border-slate-100 bg-white">
                  {g.items.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => !readOnly && onToggle?.(c)} disabled={readOnly || !onToggle}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-slate-50 disabled:cursor-default">
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${c.done ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300"}`}>
                          {c.done && <Icon d={CHECK} className="h-3.5 w-3.5" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-[14px] ${c.done ? "text-slate-500" : "text-[#0b1f3a]"}`}>{c.short}
                            {c.is_required && !c.done && <span className="ml-1.5 text-[11px] font-semibold text-[#be123c]">{t("required")}</span>}</span>
                          {c.done && c.done_by_name && <span className="block text-[11.5px] text-slate-400">{c.done_by_name}{c.done_at ? ` · ${fmt.time(new Date(c.done_at))}` : ""}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------
// 3 · Revisión final de la encargada  ·  4 · Firma del cliente (opcional)
// ---------------------------------------------------------------------
export function FinalCard({ jobId, companyId, visitId, data, reload, missing, readOnly, onToast, variant = "tech" }: {
  jobId: string; companyId: string; visitId: string | null | undefined; data: CleanData; reload: () => void; missing: number;
  readOnly?: boolean; onToast?: (m: string) => void; variant?: "tech" | "office";
}) {
  const t = useTranslations("cleanChecks");
  const fmt = useFmt();
  const jobErr = useJobError();
  const r = data.review;
  const locked = readOnly || data.locked;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [signOpen, setSignOpen] = useState(false);
  const [signUrl, setSignUrl] = useState("");
  const arrived = Boolean(r?.arrival_status), finalDone = Boolean(r?.final_at);
  const ready = arrived && missing === 0;

  useEffect(() => {
    if (r?.sign_path) signJobFiles(jobId, [r.sign_path]).then((m) => setSignUrl(m[r.sign_path as string] ?? ""));
    else setSignUrl("");
  }, [r?.sign_path, jobId]);

  async function approve(done: boolean) {
    setBusy("final");
    const { error } = await createClient().rpc("clean_final_set", { p_job: jobId, p_visit: visitId ?? null, p_done: done, p_note: done ? note.trim() || null : null });
    setBusy("");
    if (error) return onToast?.(jobErr(error));
    if (done) { setNote(""); onToast?.(t("finalSaved")); }
    reload();
  }
  async function clearSign() {
    if (!(await askConfirm({ title: t("removeSignQ"), confirmLabel: t("remove"), tone: "danger" }))) return;
    const { data: old, error } = await createClient().rpc("clean_sign_set", { p_job: jobId, p_visit: visitId ?? null, p_name: null, p_path: null });
    if (error) return onToast?.(jobErr(error));
    if (typeof old === "string" && old) removeJobFiles(jobId, [old]);
    reload();
  }
  const pad = variant === "office" ? "p-5" : "px-4 py-3";

  return (
    <>
      <section className={`${card} mt-3 ${pad}`}>
        <div className="flex items-start gap-3">
          <StepDot n={3} done={finalDone} />
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("finalTitle")}</h3>
            <p className="text-[12.5px] text-slate-500">
              {finalDone ? t("finalBy", { name: r?.final_by_name ?? "", when: r?.final_at ? fmt.dateTime(new Date(r.final_at)) : "" })
                : !arrived ? t("finalNeedArrival") : missing ? t("finalNeedItems", { count: missing }) : data.can_final ? t("finalReady") : t("finalWaitLead")}
            </p>
            {finalDone && r?.final_note && <p className="mt-1 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-[13.5px] text-[#0b1f3a]">{r.final_note}</p>}
          </div>
        </div>
        {!locked && data.can_final && !finalDone && ready && (
          <div className="mt-3">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("finalNotePh")} className={inputClass} />
            <div className="mt-2 flex justify-end">
              <button type="button" onClick={() => approve(true)} disabled={busy === "final"}
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#152b4d] active:scale-95 disabled:opacity-60">
                <Icon d={CHECK} />{t("approve")}</button>
            </div>
          </div>
        )}
        {!locked && data.can_final && finalDone && (
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={() => approve(false)} disabled={busy === "final"} className="h-8 whitespace-nowrap px-2 text-[13px] font-semibold text-slate-500 hover:text-[#be123c]">{t("undo")}</button>
          </div>
        )}
      </section>

      <section className={`${card} mt-3 ${pad}`}>
        <div className="flex items-start gap-3">
          <StepDot n={4} done={Boolean(r?.sign_path)} />
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("signTitle")} <span className="text-[12px] font-normal text-slate-400">{t("optional")}</span></h3>
            <p className="text-[12.5px] text-slate-500">{r?.sign_path ? t("signedBy", { name: r.sign_name ?? "", when: r.sign_at ? fmt.dateTime(new Date(r.sign_at)) : "" }) : t("signHint")}</p>
          </div>
        </div>
        {signUrl && (
          <div className="mt-3 flex items-end gap-3">
            <img src={signUrl} alt={t("signTitle")} className="h-20 max-w-[16rem] rounded-lg border border-slate-200 bg-white object-contain" />
            {!locked && <button type="button" onClick={clearSign} className="h-8 whitespace-nowrap px-2 text-[13px] font-semibold text-slate-500 hover:text-[#be123c]">{t("remove")}</button>}
          </div>
        )}
        {!locked && !r?.sign_path && (
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={() => setSignOpen(true)}
              className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-[#0f766e] transition-colors hover:border-[#14a39a] active:scale-95">
              <Icon d="M3 17c3-3 5-9 7-9s-1 9 1 9 3-4 4-4 1 3 3 3M3 21h18" />{t("signBtn")}</button>
          </div>
        )}
      </section>

      {signOpen && <SignSheet jobId={jobId} companyId={companyId} visitId={visitId} onClose={() => setSignOpen(false)} onSaved={() => { setSignOpen(false); onToast?.(t("signSaved")); reload(); }} onToast={onToast} />}
    </>
  );
}

// Ventana para que el cliente firme con el dedo
function SignSheet({ jobId, companyId, visitId, onClose, onSaved, onToast }: {
  jobId: string; companyId: string; visitId: string | null | undefined; onClose: () => void; onSaved: () => void; onToast?: (m: string) => void;
}) {
  const t = useTranslations("cleanChecks");
  const jobErr = useJobError();
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false), last = useRef<{ x: number; y: number } | null>(null);
  const [name, setName] = useState("");
  const [inked, setInked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    c.width = w * ratio; c.height = h * ratio;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.scale(ratio, ratio); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b1f3a";
  }, []);
  const pos = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const down = (e: React.PointerEvent) => { e.preventDefault(); ref.current?.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = ref.current?.getContext("2d"); const p = pos(e); if (!ctx || !last.current) return;
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p; setInked(true);
  };
  const up = () => { drawing.current = false; last.current = null; };
  function clear() {
    const c = ref.current, ctx = c?.getContext("2d"); if (!c || !ctx) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.restore();
    setInked(false);
  }
  async function save() {
    if (!name.trim()) return onToast?.(t("needName"));
    if (!inked || !ref.current) return onToast?.(t("needInk"));
    setBusy(true);
    const blob = await new Promise<Blob | null>((ok) => ref.current!.toBlob(ok, "image/jpeg", 0.85));
    if (!blob) { setBusy(false); return; }
    const up = await uploadJobFile({ companyId, jobId, body: blob, ext: "jpg", mime: "image/jpeg" });
    if ("error" in up) { setBusy(false); return onToast?.(t("photoFail", { why: up.error })); }
    const { data: old, error } = await createClient().rpc("clean_sign_set", { p_job: jobId, p_visit: visitId ?? null, p_name: name.trim(), p_path: up.path });
    setBusy(false);
    if (error) { removeJobFiles(jobId, [up.path]); return onToast?.(jobErr(error)); }
    if (typeof old === "string" && old) removeJobFiles(jobId, [old]);
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[16px] font-semibold text-[#0b1f3a]">{t("signTitle")}</h3>
          <button type="button" onClick={onClose} aria-label={t("cancel")} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-transform hover:rotate-90 hover:text-red-600">
            <Icon d="M6 6l12 12M18 6 6 18" /></button>
        </div>
        <p className="mt-1 text-[13px] text-slate-500">{t("signSheetHint")}</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("customerName")} className={`${inputClass} mt-3`} />
        <div className="relative mt-3">
          <canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
            className="h-44 w-full touch-none rounded-xl border border-dashed border-slate-300 bg-white" />
          {!inked && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] text-slate-300">{t("signHere")}</span>}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={clear} className="h-9 whitespace-nowrap px-2 text-[13px] font-semibold text-slate-500 hover:text-[#0f766e]">{t("clear")}</button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-9 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-slate-600">{t("cancel")}</button>
            <button type="button" onClick={save} disabled={busy}
              className="h-9 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60">{t("saveSign")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

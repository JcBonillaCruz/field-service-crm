"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useJobError } from "@/i18n/useFmt";
import DatePicker from "@/components/ui/DatePicker";
import SelectMenu from "@/components/ui/SelectMenu";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { TeamMember, isoDay } from "@/lib/jobs";
import { PERMIT_KINDS, Permit, PermitKind, PermitStatus, needOf, uploadPermitFile } from "@/lib/permits";
import { usePermitText } from "@/components/permits/PermitBits";

// =====================================================================
// Paso M.0b · Un permiso avanza con UN botón: el que toca según lo que falta.
//  Por confirmar → ¿lleva? · Falta pedirlo → Ya lo pedí · Pedido → Ya lo aprobaron · Aprobado → Poner fecha
//  · Con fecha → ¿Pasó o no pasó? · No pasó → Nueva fecha.
// =====================================================================
export type FlowMode = "date" | "result" | "edit";
const main = "h-11 rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60";
export const ghostBtn = "h-11 rounded-xl border border-slate-300 bg-white px-4 text-[14px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] disabled:opacity-60";
const inp = "h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0b1f3a] focus:bg-white";
const lab = "mb-1.5 block text-[13.5px] font-semibold text-slate-700";

export function PermitNext({ p, canManage, onDone, onToast, small = false }: { p: Permit; canManage: boolean; onDone: () => void; onToast?: (m: string, err?: boolean) => void; small?: boolean }) {
  const { t } = usePermitText();
  const jobErr = useJobError();
  const [mode, setMode] = useState<FlowMode | null>(null);
  const [busy, setBusy] = useState(false);
  const need = needOf(p);
  async function set(status: PermitStatus, more: Partial<Permit> = {}) {
    setBusy(true);
    const { error } = await createClient().from("city_permits").update({ status, ...more }).eq("id", p.id);
    setBusy(false);
    if (error) return onToast?.(jobErr(error), true);
    onToast?.(t("saved")); onDone();
  }
  const b = small ? `${main} !h-10 !px-3.5 !text-[13.5px]` : main, g = small ? `${ghostBtn} !h-10 !px-3.5 !text-[13.5px]` : ghostBtn;
  const today = isoDay(new Date());
  const result = <button type="button" onClick={() => setMode("result")} className={need === "coming" ? g : b}>{t("act.result")}</button>;
  return (
    <>
      <span className="flex flex-wrap gap-2">
        {canManage && need === "check" && <><button type="button" disabled={busy} onClick={() => set("needed")} className={b}>{t("act.yes")}</button><button type="button" disabled={busy} onClick={() => set("not_required")} className={g}>{t("act.no")}</button></>}
        {canManage && need === "request" && <button type="button" disabled={busy} onClick={() => set("requested", { requested_on: today })} className={b}>{t("act.requested")}</button>}
        {canManage && need === "wait" && <button type="button" onClick={() => setMode("edit")} className={b}>{t("act.approved")}</button>}
        {canManage && need === "date" && <button type="button" onClick={() => setMode("date")} className={b}>{t("act.date")}</button>}
        {(need === "today" || need === "late" || (need === "coming" && !small)) && result}
        {canManage && need === "coming" && <button type="button" onClick={() => setMode("date")} className={g}>{t("act.move")}</button>}
        {canManage && need === "failed" && <button type="button" onClick={() => setMode("date")} className={b}>{t("act.again")}</button>}
      </span>
      {mode && <PermitDialog p={p} mode={mode} approve={need === "wait" && mode === "edit"} onClose={() => setMode(null)} onDone={(m) => { setMode(null); onToast?.(m); onDone(); }} />}
    </>
  );
}

export function PermitDialog({ p, mode, approve = false, onClose, onDone }: { p: Permit; mode: FlowMode; approve?: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const { t, kind } = usePermitText();
  const tc = useTranslations("common");
  const jobErr = useJobError();
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  // fecha
  const [on, setOn] = useState(p.status === "failed" ? "" : p.inspect_on ?? ""), [from, setFrom] = useState(p.inspect_from?.slice(0, 5) ?? ""), [to, setTo] = useState(p.inspect_to?.slice(0, 5) ?? ""), [who, setWho] = useState(p.inspect_by ?? "");
  const [team, setTeam] = useState<TeamMember[]>([]);
  useEffect(() => { if (mode === "date") createClient().rpc("job_team", { p_company: p.company_id }).then(({ data }) => setTeam((data ?? []) as TeamMember[])); }, [mode, p.company_id]);
  // resultado
  const [passed, setPassed] = useState<boolean | null>(null), [note, setNote] = useState("");
  // datos
  const [k, setK] = useState<PermitKind>(p.kind), [city, setCity] = useState(p.city ?? ""), [number, setNumber] = useState(p.number ?? "");
  const [file, setFile] = useState<File | null>(null), [drop, setDrop] = useState(false);
  const pick = useRef<HTMLInputElement>(null);

  async function save() {
    if (busy) return;
    if (mode === "date" && !on) return setErr(t("eDate"));
    if (mode === "date" && from && to && to <= from) return setErr(t("eHours"));
    if (mode === "result" && passed === null) return setErr(t("eResult"));
    setBusy(true); setErr("");
    let path: string | null = null;
    if (file) {
      const up = await uploadPermitFile(p, file);
      if ("error" in up) { setBusy(false); return setErr(t("eFile", { why: up.error })); }
      path = up.path;
    }
    const sb = createClient();
    const { error } = mode === "result"
      ? await sb.rpc("permit_result", { p_permit: p.id, p_passed: passed, p_note: note.trim() || null, p_photo: path })
      : !p.id
      ? await sb.from("city_permits").insert({ company_id: p.company_id, job_id: p.job_id, project_id: p.project_id, status: "needed", kind: k, city: city.trim() || null, number: number.trim() || null, file_path: path, file_name: path ? file!.name.slice(0, 120) : null })
      : await sb.from("city_permits").update(mode === "date"
        ? { status: "scheduled", inspect_on: on, inspect_from: from || null, inspect_to: to || null, inspect_by: who || null }
        : { kind: k, city: city.trim() || null, number: number.trim() || null, ...(path ? { file_path: path, file_name: file!.name.slice(0, 120) } : drop ? { file_path: null, file_name: null } : {}), ...(approve ? { status: "approved", approved_on: isoDay(new Date()) } : {}) }).eq("id", p.id);
    setBusy(false);
    if (error) return setErr(jobErr(error));
    if (mode === "result" && p.job_id) fetch("/api/jobs/permit-event", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permitId: p.id }) }).catch(() => null);
    onDone(mode === "result" ? t(passed ? "savedPassed" : "savedFailed") : t("saved"));
  }
  const title = mode === "date" ? t("dateTitle") : mode === "result" ? t("resultTitle") : approve ? t("approveTitle") : !p.id ? t("add") : t("editTitle");
  const fileBox = (accept: string, text: string, camera = false) => (
    <>
      <button type="button" onClick={() => pick.current?.click()} className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-400 bg-slate-50 px-4 py-3 text-[14px] font-semibold text-slate-700 hover:border-[#0b1f3a]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={camera ? "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" : "M14 3H7v18h10V6zM14 3v4h4M12 17v-6M9.5 13.5 12 11l2.5 2.5"} /></svg>
        <span className="min-w-0 truncate">{file ? file.name : text}</span>
      </button>
      <input ref={pick} type="file" accept={accept} hidden onChange={(e) => { setErr(""); setFile(e.target.files?.[0] ?? null); setDrop(false); e.target.value = ""; }} />
    </>
  );
  return (
    <PopLayer onClose={onClose} label={title} className="items-end justify-center bg-[#0b1f3a]/45 sm:items-center sm:p-5">
      <div className="max-h-[94vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-[500px] sm:rounded-3xl sm:p-7">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div><h3 className="text-[20px] font-bold text-[#0b1f3a]">{title}</h3><p className="text-[13.5px] text-slate-600">{[kind(p.kind), p.city, p.number].filter(Boolean).join(" · ")}</p></div>
          <button type="button" onClick={onClose} aria-label={tc("close")} className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </div>
        <div className="space-y-4">
          {mode === "date" && (<>
            <div><span className={lab}>{t("day")}</span><DatePicker value={on} onChange={(v) => { setErr(""); setOn(v); }} /></div>
            <div className="grid grid-cols-2 gap-3">
              <label><span className={lab}>{t("from")}</span><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={inp} /></label>
              <label><span className={lab}>{t("to")}</span><input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={inp} /></label>
            </div>
            <div><span className={lab}>{t("who")}</span><SelectMenu value={who} ariaLabel={t("who")} options={[{ value: "", label: t("nobody") }, ...team.map((m) => ({ value: m.user_id, label: m.full_name }))]} onChange={setWho} /></div>
          </>)}
          {mode === "result" && (<>
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={title}>
              <button type="button" role="radio" aria-checked={passed === true} onClick={() => { setErr(""); setPassed(true); }} className={`h-14 rounded-xl border-2 text-[16px] font-bold ${passed === true ? "border-[#15803d] bg-[#15803d] text-white" : "border-slate-300 bg-white text-[#15803d] hover:border-[#15803d]"}`}>{t("passed")}</button>
              <button type="button" role="radio" aria-checked={passed === false} onClick={() => { setErr(""); setPassed(false); }} className={`h-14 rounded-xl border-2 text-[16px] font-bold ${passed === false ? "border-[#b4123c] bg-[#b4123c] text-white" : "border-slate-300 bg-white text-[#b4123c] hover:border-[#b4123c]"}`}>{t("failed")}</button>
            </div>
            <label className="block"><span className={lab}>{t("inspNote")}</span><textarea value={note} maxLength={1000} rows={3} onChange={(e) => setNote(e.target.value)} placeholder={t(passed === false ? "notePhFail" : "notePh")} className={`${inp} h-auto resize-none py-3`} /></label>
            {fileBox("image/*", t("tagPhoto"), true)}
          </>)}
          {mode === "edit" && (<>
            <div><span className={lab}>{t("kindLabel")}</span><SelectMenu value={k} ariaLabel={t("kindLabel")} options={PERMIT_KINDS.map((x) => ({ value: x, label: kind(x) }))} onChange={(v) => setK(v as PermitKind)} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className={lab}>{t("city")}</span><input value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} placeholder="Carrollton" className={inp} /></label>
              <label><span className={lab}>{t("number")}</span><input value={number} maxLength={60} onChange={(e) => setNumber(e.target.value)} className={inp} /></label>
            </div>
            <div><span className={lab}>{t("file")}</span>{fileBox("application/pdf,image/*", p.file_path && !drop ? t("fileSwap", { name: p.file_name ?? "PDF" }) : t("fileAdd"))}
              {p.file_path && !drop && !file && <button type="button" onClick={() => setDrop(true)} className="mt-1.5 rounded-lg px-2 py-1 text-[13px] font-semibold text-[#b4123c] hover:bg-[#fff1f3]">{t("fileDrop")}</button>}</div>
          </>)}
          {err && <p role="alert" className="rounded-lg bg-[#fff1f3] px-3 py-2 text-[13.5px] font-semibold text-[#b4123c]">{err}</p>}
          <div className="flex justify-end gap-2.5"><button type="button" onClick={onClose} className={ghostBtn}>{tc("cancel")}</button><button type="button" onClick={save} disabled={busy} className={`${main} flex-1 sm:flex-none`}>{busy ? tc("saving") : tc("save")}</button></div>
        </div>
      </div>
    </PopLayer>
  );
}

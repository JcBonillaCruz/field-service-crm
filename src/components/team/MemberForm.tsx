"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTeamBase } from "@/components/team/useTeamBase";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { Role, formatPhone } from "@/lib/types";
import Avatar from "@/components/Avatar";
import { inputClass } from "@/components/customers/ui";
import RoleCards from "@/components/team/RoleCards";
import { Member } from "@/lib/team";
import { useLocale, useTranslations } from "next-intl";
import { useTeamTx } from "@/i18n/useTeamTx";
import { intlTag } from "@/i18n/config";
import SelectMenu from "@/components/ui/SelectMenu";
import { PAY_TYPES, PayType, WorkerType, defaultReceives } from "@/lib/operations";
import { DedHandle, DeductionsTab, HistoryTab, OffTab, PersonPay } from "@/components/team/payroll/PersonTabs";
import { TYPE_BASES, TYPE_KINDS, TypeBase, TypeKind } from "@/lib/type-pay";

export type WorkProfile = { worker_type: WorkerType; can_receive_jobs: boolean | null; business_name: string | null } | null;
export type MemberTypeRate = { job_type_id: string; pay_kind: TypeKind; amount: number; percent_base: TypeBase; crew_amount?: number | null };
type TypeRow = { kind: "general" | TypeKind; amount: string; base: TypeBase; crew?: string };
export type PayRate = { pay_type: PayType; rate: number; overtime_rate: number | null; notes: string | null; updated_at?: string; updated_by_name?: string | null; crew_rate?: number | null } | null;

type ProfileTab = "data" | "pay" | "ded" | "hist" | "off";
// Paso N.1b: pestañas Datos · Pago · Descuentos · Historial · Días libres (Datos y Pago son los mismos de antes).
// Editar a un miembro: rol, puesto, teléfono, activo. Pantalla completa (menú + formulario).
export default function MemberForm({ companyId, member, myRole, isMe, work = null, pay = null, workReady = true, typeReady = false, jobTypes = [], typeRates = [], payroll = null, initialTab = "data", backTo, canOff = false }: {
  payroll?: PersonPay | null;                                 // Paso N.1b: descuentos y acumulado (solo dueño y manager)
  initialTab?: ProfileTab; backTo?: string; canOff?: boolean;
  companyId: string; member: Member; myRole: Role; isMe: boolean; work?: WorkProfile; pay?: PayRate; workReady?: boolean;
  typeReady?: boolean;                                        // ya se corrió el SQL 5.10f
  jobTypes?: { id: string; name: string; active: boolean }[]; // tipos de trabajo de la compañía
  typeRates?: MemberTypeRate[];                               // lo que ya tiene guardado por tipo
}) {
  const tm = useTranslations("teamMember");
  const teamError = useTeamTx().err;
  const tag = intlTag(useLocale());
  const KIND_OPTS = [{ value: "general", label: tm("general") }, ...TYPE_KINDS.map((k) => ({ value: k.value, label: tm(`kind.${k.value}`) }))];
  const BASE_OPTS = TYPE_BASES.map((b) => ({ value: b.value, label: tm(`base.${b.value}`) }));
  const router = useRouter();
  const teamBase = useTeamBase(), base = backTo ?? teamBase;
  // Paso 5.3: empleado directo o subcontratista · puede recibir trabajos · tarifa (solo el dueño la ve)
  const [wType, setWType] = useState<WorkerType>(work?.worker_type ?? "employee");
  const [gets, setGets] = useState<boolean>(work?.can_receive_jobs ?? defaultReceives(member.role));
  const [business, setBusiness] = useState(work?.business_name ?? "");
  const isOwner = myRole === "owner";
  // Paso 5.10f: las tarifas las ven y guardan dueño y manager (el manager no la suya ni la de otro manager o del dueño)
  const canPay = isOwner || (typeReady && myRole === "manager" && !isMe && member.role !== "owner" && member.role !== "manager");
  const [typeRows, setTypeRows] = useState<Record<string, TypeRow>>(() =>
    Object.fromEntries(typeRates.map((t) => [t.job_type_id, { kind: t.pay_kind, amount: String(Number(t.amount)), base: t.percent_base, crew: t.crew_amount == null ? "" : String(Number(t.crew_amount)) }])));
  // Paso 7.6c: lo que se paga cuando el trabajo lo hacen 2 o más personas (cuadrilla)
  const [crewRate, setCrewRate] = useState(pay?.crew_rate != null ? String(pay.crew_rate) : "");
  const setType = (id: string, patch: Partial<TypeRow>) => setTypeRows((m) => ({ ...m, [id]: { ...(m[id] ?? { kind: "general", amount: "", base: "job" }), ...patch } }));
  // Se muestran los tipos activos y cualquiera que ya tenga un pago guardado
  const shownTypes = jobTypes.filter((t) => t.active || typeRows[t.id]);
  const [payType, setPayType] = useState<PayType>(pay?.pay_type ?? "hourly");
  const [rate, setRate] = useState(pay ? String(pay.rate) : "");
  const [ot, setOt] = useState(pay?.overtime_rate != null ? String(pay.overtime_rate) : "");
  const [payNotes, setPayNotes] = useState(pay?.notes ?? "");
  const [role, setRole] = useState<Role>(member.role);
  const [job, setJob] = useState(member.job_title ?? "");
  const [phone, setPhone] = useState(member.phone ?? "");
  const [active, setActive] = useState(member.is_active);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const locked = myRole === "manager" && (member.role === "owner" || member.role === "manager");
  const roles: Role[] = myRole === "owner" ? ["technician", "office", "manager", "owner"] : ["technician", "office"];

  const ded = useRef<DedHandle>(null), th = useTranslations("payHome");
  const isSub = wType === "subcontractor";
  const tabs = ([["data", true], ["pay", canPay && workReady], ["ded", Boolean(payroll) && !isSub], ["hist", Boolean(payroll)], ["off", canOff]] as [ProfileTab, boolean][]).filter((x) => x[1]).map((x) => x[0]);
  const [tabRaw, setTab] = useState<ProfileTab>(initialTab);
  const tab = tabs.includes(tabRaw) ? tabRaw : "data", readOnly = tab === "hist" || tab === "off";
  const LABEL: Record<ProfileTab, string> = { data: th("tabData"), pay: th("tabPay"), ded: th("tabDed"), hist: th("tabHist"), off: th("tabOff") };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    if (locked && tab !== "ded") return setError(tm("eLocked"));
    setSaving(true); setError("");
    const e2 = await ded.current?.save();
    if (e2) { setSaving(false); setTab("ded"); return setError(e2); }
    if (locked) { router.push(base); router.refresh(); return; }
    const sb = createClient();
    const { error: err } = await sb.rpc("team_update_member", { p_company: companyId, p_user: member.user_id, p_role: role, p_active: active, p_job_title: job, p_phone: phone });
    if (err) { setSaving(false); return setError(teamError(err)); }
    if (workReady) {
      const w = await sb.rpc("team_save_work_profile", { p_company: companyId, p_user: member.user_id, p_type: wType, p_can_receive: gets, p_business: wType === "subcontractor" ? business : null });
      if (w.error) { setSaving(false); return setError(w.error.hint || teamError(w.error)); }
      const byType = payType === "per_job" || payType === "percent";
      const types = !byType ? [] : shownTypes.map((t) => ({ t, row: typeRows[t.id] })).filter((x) => x.row && x.row.kind !== "general" && x.row.amount.trim() !== "")
        .map((x) => ({ job_type_id: x.t.id, name: x.t.name, pay_kind: x.row.kind as TypeKind, amount: Number(x.row.amount), percent_base: x.row.kind === "percent" ? x.row.base : "job" }));
      if (canPay && (rate.trim() || pay || types.length)) {
        const r = Number(rate || 0), o = ot.trim() ? Number(ot) : null;
        if (!Number.isFinite(r) || r < 0 || (o !== null && (!Number.isFinite(o) || o < 0))) { setSaving(false); return setError(tm("eRates")); }
        const bad = types.find((x) => !Number.isFinite(x.amount) || x.amount < 0 || (x.pay_kind === "percent" && x.amount > 100));
        if (bad) { setSaving(false); return setError(bad.pay_kind === "percent" ? tm("eBadPct", { name: bad.name }) : tm("eBad", { name: bad.name })); }
        const base = { p_company: companyId, p_user: member.user_id, p_pay_type: payType, p_rate: r, p_overtime: payType === "hourly" ? o : null, p_notes: payNotes };
        // Sin el SQL 5.10f se guarda solo la tarifa general, como antes
        const pr = typeReady
          ? await sb.rpc("team_save_pay_rates", { ...base, p_types: types.map(({ job_type_id, pay_kind, amount, percent_base }) => ({ job_type_id, pay_kind, amount, percent_base })) })
          : await sb.rpc("team_save_pay", base);
        if (pr.error) { setSaving(false); return setError(pr.error.hint || teamError(pr.error)); }
        // Paso 7.6c: tarifa en cuadrilla (general y por tipo). Sin el SQL 7.6c no pasa nada.
        if (typeReady && byType) {
          const cr = crewRate.trim() === "" ? null : Number(crewRate);
          if (cr !== null && (!Number.isFinite(cr) || cr < 0 || (payType === "percent" && cr > 100))) { setSaving(false); return setError(tm("eRates")); }
          await sb.rpc("team_save_crew_rate", { p_company: companyId, p_user: member.user_id, p_crew_rate: cr }).then(() => null, () => null);
          const crewTypes = shownTypes.map((t) => ({ job_type_id: t.id, crew_amount: (typeRows[t.id]?.crew ?? "").trim() })).filter((x) => x.crew_amount !== "")
            .map((x) => ({ job_type_id: x.job_type_id, crew_amount: Number(x.crew_amount) }));
          const ca = await sb.rpc("team_save_crew_amounts", { p_company: companyId, p_user: member.user_id, p_types: crewTypes });
          if (ca.error && !/Could not find|does not exist/.test(ca.error.message)) { setSaving(false); return setError(ca.error.hint || teamError(ca.error)); }
        }
      }
    }
    router.push(base); router.refresh();
  }

  async function remove() {
    if (!(await confirmDelete({ title: tm("removeQ", { name: member.full_name }), message: tm("removeMsg") }))) return;
    const res = await fetch("/api/team/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: member.user_id }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return setError(data.error || tm("eRemove"));
    router.replace(base); router.refresh();
  }

  const close = () => router.push(base);
  const lbl = "mb-1 block text-[12.5px] font-medium text-slate-500";
  const money = (v: string, pct: boolean) => (v.trim() ? (pct ? `${v}%` : `$${v}`) : "");
  const isPct = payType === "percent";
  const byType = payType === "per_job" || payType === "percent";
  const toggle = (on: boolean, set: () => void, text: string) => (
    <button type="button" role="switch" aria-checked={on} disabled={locked} onClick={set} className="flex items-center gap-3 py-1 disabled:opacity-60">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      <span className="text-[14px] text-slate-700">{text}</span>
    </button>
  );
  const moneyInput = (value: string, onChange: (v: string) => void, pct: boolean, label: string, placeholder = "0.00", cls = "") => (
    <div className={`relative ${cls}`}>
      {!pct && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-400">$</span>}
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))} placeholder={placeholder} aria-label={label}
        className={`${inputClass} h-10 ${pct ? "pr-7" : "pl-6"}`} />
      {pct && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-400">%</span>}
    </div>
  );
  const teamIcon = <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19a5.5 5.5 0 0 1 11 0M10.5 19a5.5 5.5 0 0 1 11 0" /></svg>;

  // Paso 7.6e: ventana emergente grande. Izquierda: datos y trabajo. Derecha: pago (por tipo en una sola línea). Abajo: rol.
  return (
    <div className="fixed inset-0 z-[70] flex bg-slate-900/45 backdrop-blur-[2px] sm:p-4 lg:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) close(); }}>
      <form onSubmit={submit} noValidate autoComplete="off" role="dialog" aria-modal="true" aria-label={tm("title")}
        className="mx-auto flex min-h-0 w-full max-w-[1180px] flex-1 flex-col overflow-hidden bg-[#f4f6f8] shadow-2xl sm:rounded-2xl">
        <div className="shrink-0 bg-[#e9eef3]">
        <div className="flex items-center gap-3 px-4 pb-1.5 pt-3 sm:px-6">
          <Avatar name={member.full_name} url={member.avatar_url} seed={member.user_id} size={42} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16.5px] font-semibold text-[#0b1f3a]">{member.full_name}{isMe && <span className="ml-2 text-[13px] font-normal text-slate-400">{tm("you")}</span>}</p>
            <p className="truncate text-[13px] text-slate-600">{member.email}</p>
          </div>
          <button type="button" onClick={close} aria-label={tm("close")} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
          <div role="tablist" className="flex gap-1 overflow-x-auto px-3 sm:px-5">
            {tabs.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setError(""); setTab(k); }}
              className={`h-[46px] shrink-0 whitespace-nowrap rounded-t-[14px] px-4 text-[14px] transition-colors sm:px-5 ${tab === k ? "bg-[#f4f6f8] font-bold text-[#0b1f3a]" : "font-medium text-slate-600 hover:text-[#0b1f3a]"}`}>{LABEL[k]}</button>)}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 text-[14px] text-[#0b1f3a] sm:p-5">
          {payroll && <div className={tab === "ded" ? "" : "hidden"}><DeductionsTab ref={ded} companyId={companyId} userId={member.user_id} pay={payroll} isSub={isSub} /></div>}
          {tab === "hist" && payroll && <HistoryTab co={payroll.co} userId={member.user_id} isSub={isSub} name={member.full_name} />}
          {tab === "off" && <OffTab companyId={companyId} userId={member.user_id} name={member.full_name} />}
          <div className={tab === "data" || tab === "pay" ? "" : "hidden"}>
            {/* Izquierda: datos y trabajo */}
            <div className={tab === "data" ? "grid items-start gap-4 lg:grid-cols-2" : "hidden"}>
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-[14.5px] font-semibold text-[#0b1f3a]">{tm("details")}</p>
                <label className="block"><span className={lbl}>{tm("job")}</span>
                  <input value={job} disabled={locked} onChange={(e) => setJob(e.target.value)} placeholder={tm("jobPh")} className={inputClass} /></label>
                <label className="block"><span className={lbl}>{tm("phone")}</span>
                  <input type="tel" value={phone} disabled={locked} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="(214) 555-0123" className={inputClass} /></label>
                {!isMe && <div><span className={lbl}>{tm("access")}</span>{toggle(active, () => setActive((v) => !v), active ? tm("active") : tm("inactive"))}</div>}
              </section>
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-[14.5px] font-semibold text-[#0b1f3a]">{tm("work")}</p>
                {!workReady && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-800">{tm.rich("needs53", { b: (c) => <b>{c}</b> })}</p>}
                <div><span className={lbl}>{tm("wType")}</span>
                  <div className="space-y-2">
                    {([["employee", tm("wEmp"), tm("wEmpD"), "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20a7 7 0 0 1 14 0"],
                      ["subcontractor", tm("wSub"), tm("wSubD"), "M4 20V9l8-5 8 5v11M9 20v-6h6v6M4 20h16"]] as [WorkerType, string, string, string][]).map(([v, l, h, d]) => (
                      <button key={v} type="button" disabled={locked} onClick={() => setWType(v)}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all disabled:opacity-60 ${wType === v ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 bg-white hover:border-[#14a39a]"}`}>
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${wType === v ? "bg-[#0f766e] text-white" : "bg-[#eef8f5] text-[#0f766e]"}`}>
                          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                        </span>
                        <span className="min-w-0"><span className="block text-[14px] font-semibold text-[#0b1f3a]">{l}</span><span className="block text-[12px] text-slate-500">{h}</span></span>
                      </button>
                    ))}
                  </div>
                </div>
                {wType === "subcontractor" && (
                  <label className="block"><span className={lbl}>{tm("biz")}</span>
                    <input value={business} disabled={locked} onChange={(e) => setBusiness(e.target.value)} placeholder={tm("bizPh")} className={inputClass} /></label>
                )}
                <div><span className={lbl}>{tm("gets")}</span>{toggle(gets, () => setGets((v) => !v), gets ? tm("getsYes") : tm("no"))}</div>
              </section>
            </div>

            {/* Derecha: pago */}
            {canPay && workReady && tab === "pay" ? (
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e9f7f4] text-[#0f766e]">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                  </span>
                  <div><p className="text-[14.5px] font-semibold text-[#0b1f3a]">{tm("payRate")}</p><p className="text-[12px] text-slate-500">{typeReady ? tm("payWho2") : tm("payWho1")}</p></div>
                </div>
                <div className={`grid gap-2.5 ${byType && typeReady ? "grid-cols-2 sm:grid-cols-[minmax(0,1fr)_8rem_9.5rem]" : "grid-cols-2 sm:grid-cols-[minmax(0,1fr)_9rem]"}`}>
                  <div className="col-span-2 sm:col-span-1"><span className={lbl}>{tm("howPaid")}</span>
                    <SelectMenu ariaLabel={tm("payType")} value={payType} onChange={(v) => setPayType(v as PayType)} options={PAY_TYPES.map((p) => ({ value: p.value, label: tm(`pt.${p.value}`) }))} /></div>
                  <div><span className={lbl}>{byType && typeReady ? tm("soloCol") : isPct ? tm("percent") : tm("amount")} <span className="font-normal text-slate-400">· {tm(`unit.${payType}`)}</span></span>
                    {moneyInput(rate, setRate, isPct, tm("rate"))}</div>
                  {byType && typeReady && (
                    <div><span className={`${lbl} flex items-center gap-1`}>{teamIcon}{tm("teamCol")}</span>
                      {moneyInput(crewRate, setCrewRate, isPct, tm("crewRate"), rate || tm("same"))}</div>
                  )}
                  {payType === "hourly" && (
                    <div><span className={lbl}>{tm("ot")} <span className="font-normal text-slate-400">· {tm("optional")}</span></span>
                      {moneyInput(ot, setOt, false, tm("otRate"))}</div>
                  )}
                  <div className="col-span-2 sm:col-span-full"><span className={lbl}>{tm("privNote")} <span className="font-normal text-slate-400">· {tm("optional")}</span></span>
                    <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder={tm("notePh")} className={inputClass} /></div>
                </div>
                {byType && typeReady && <p className="mt-1.5 text-[12px] text-slate-500">{tm("crewRateHint")}</p>}

                {/* Pago por tipo de trabajo: en computadora una sola línea (tipo · cómo · solo · equipo de trabajo); en celular dos líneas */}
                {byType && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <p className="text-[14px] font-semibold text-[#0b1f3a]">{tm("byType")}</p>
                    <p className="mt-0.5 text-[12.5px] text-slate-500">{isPct ? tm("byTypeHintPct") : tm("byTypeHintAmt")}</p>
                    {!typeReady ? <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">{tm.rich("needs510f", { b: (c) => <b>{c}</b> })}</p>
                      : !shownTypes.length ? <p className="mt-3 text-[13px] text-slate-500">{tm("noTypes")}</p>
                      : (
                        <>
                          <div className="mt-3 hidden grid-cols-[minmax(0,1fr)_10.5rem_7rem_8rem] gap-2.5 px-1 text-[12px] font-medium text-slate-400 sm:grid">
                            <span>{tm("typeCol")}</span><span>{tm("howCol")}</span><span>{tm("soloCol")}</span><span className="flex items-center gap-1">{teamIcon}{tm("teamCol")}</span>
                          </div>
                          <ul className="mt-1 divide-y divide-slate-100">
                            {shownTypes.map((t) => {
                              const row = typeRows[t.id] ?? { kind: "general" as const, amount: "", base: "job" as TypeBase };
                              const rowPct = row.kind === "general" ? isPct : row.kind === "percent";
                              const inherit = money(crewRate || rate, isPct);
                              return (
                                <li key={t.id} className="px-1 py-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_10.5rem_7rem_8rem] sm:items-center sm:gap-2.5">
                                  <p className="min-w-0 truncate text-[14px] font-semibold text-[#0b1f3a] sm:font-medium">{t.name}{!t.active && <span className="ml-1.5 text-[12px] font-normal text-slate-400">{tm("inactiveP")}</span>}</p>
                                  <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-2 sm:contents">
                                    <SelectMenu ariaLabel={tm("howIsPaid", { name: t.name })} value={row.kind} onChange={(v) => setType(t.id, { kind: v as TypeRow["kind"] })} options={KIND_OPTS} />
                                    {row.kind === "general"
                                      ? <p className="pr-1 text-right text-[13px] text-slate-400 sm:text-left sm:pl-3">{money(rate, isPct) || tm("notSet")}</p>
                                      : moneyInput(row.amount, (v) => setType(t.id, { amount: v }), row.kind === "percent", row.kind === "percent" ? tm("pctFor", { name: t.name }) : tm("amtFor", { name: t.name }))}
                                  </div>
                                  <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-2 sm:mt-0 sm:block">
                                    <span className="flex items-center gap-1.5 text-[12.5px] text-slate-600 sm:hidden">{teamIcon}{tm("teamCol")}</span>
                                    {moneyInput(row.crew ?? "", (v) => setType(t.id, { crew: v }), rowPct, tm("crewFor", { name: t.name }), row.kind === "general" ? inherit || tm("same") : tm("same"))}
                                  </div>
                                  {row.kind === "percent" && (
                                    <div className="mt-2 grid items-center gap-2 sm:col-span-4 sm:mt-1 sm:grid-cols-[minmax(0,1fr)_18.5rem]">
                                      <p className="text-[12.5px] text-slate-500">{row.base === "no_parts" ? tm("baseNoParts") : tm("baseJob")}</p>
                                      <SelectMenu ariaLabel={tm("baseFor", { name: t.name })} value={row.base} onChange={(v) => setType(t.id, { base: v as TypeBase })} options={BASE_OPTS} />
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </>
                      )}
                  </div>
                )}
                {pay?.updated_at && <p className="mt-2.5 text-[12px] text-slate-400">{(() => { const d = new Date(pay.updated_at).toLocaleDateString(tag, { month: "short", day: "numeric", year: "numeric" }); return pay.updated_by_name ? tm("changedBy", { d, by: pay.updated_by_name }) : tm("changed", { d }); })()}</p>}
              </section>
            ) : null}
          </div>

          <section className={`mt-4 rounded-2xl border border-slate-200 bg-white p-4 ${tab === "data" ? "" : "hidden"}`}>
            <p className="mb-3 text-[14.5px] font-semibold text-[#0b1f3a]">{tm("role")}</p>
            {locked && <p className="mb-3 text-[13.5px] text-slate-500">{tm("onlyOwner")}</p>}
            <RoleCards value={role} onChange={setRole} roles={roles.includes(member.role) ? roles : [member.role, ...roles]} disabled={locked} />
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
          {!isMe && !locked && tab === "data" && <button type="button" onClick={remove} className="whitespace-nowrap text-[13.5px] font-medium text-red-600 hover:underline">{tm("remove")}</button>}
          {error && <p role="alert" className="min-w-0 flex-1 text-[13px] text-red-600">{error}</p>}
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={close} className="whitespace-nowrap rounded-xl px-4 py-2.5 text-[14px] font-semibold text-slate-500 hover:bg-slate-100">{readOnly ? th("close") : tm("cancel")}</button>
            {!readOnly && <button type="submit" disabled={saving} className="whitespace-nowrap rounded-xl bg-[#0b1f3a] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-60">{saving ? tm("saving") : tm("save")}</button>}
          </span>
        </div>
      </form>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";
import type { CrewPerson } from "@/components/team/CrewPeople";
import PayWindow, { H, Lbl, NumBox, White } from "@/components/team/payroll/PayWindow";
import { DedHandle, DeductionsTab, HistoryTab, PersonPay } from "@/components/team/payroll/PersonTabs";
import { usePayTx } from "@/components/team/payroll/usePayTx";

// Paso N.1b · Perfil de la gente de cuadrilla sin app: Pago (lo mismo de antes) · Descuentos · Historial
type Tab = "pay" | "ded" | "hist";
export default function CrewProfile({ companyId, person, jobTypes, pay, tab: first, backTo }: { companyId: string; person: CrewPerson; jobTypes: { id: string; name: string }[]; pay: PersonPay; tab: Tab; backTo: string }) {
  const t = useTranslations("crewPeople"), th = useTranslations("payHome"), { t: tt } = usePayTx();
  const router = useRouter(), ded = useRef<DedHandle>(null);
  const [tab, setTab] = useState<Tab>(first);
  const [wt, setWt] = useState(person.worker_type), [pt, setPt] = useState<string>(person.pay_type ?? "per_job"), [rate, setRate] = useState(person.pay_rate != null ? String(person.pay_rate) : "");
  const [types, setTypes] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(person.type_rates).map(([k, v]) => [k, String(v)])));
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const close = () => { router.push(backTo); router.refresh(); };

  async function save() {
    const r = rate.trim() === "" ? null : Number(rate);
    if (r !== null && (!Number.isFinite(r) || r < 0 || (pt === "percent" && r > 100))) return setError(t("eRate"));
    setBusy(true); setError("");
    if (dirty) {
      const sb = createClient();
      const a = await sb.from("crew_member_pay").upsert({ member_id: person.id, company_id: companyId, worker_type: wt, pay_type: r == null ? null : pt, pay_rate: r, updated_at: new Date().toISOString() });
      if (a.error) { setBusy(false); return setError(t("eSave")); }
      const del = await sb.from("crew_member_job_rates").delete().eq("member_id", person.id);
      const rows = pt === "per_job" ? Object.entries(types).filter(([, v]) => v.trim() !== "" && Number(v) >= 0).map(([job_type_id, v]) => ({ company_id: companyId, member_id: person.id, job_type_id, amount: Number(v) })) : [];
      if (!del.error && rows.length) { const b = await sb.from("crew_member_job_rates").insert(rows); if (b.error) { setBusy(false); return setError(t("eSave")); } }
    }
    const e = await ded.current?.save();
    setBusy(false);
    if (e) { setTab("ded"); return setError(e); }
    close();
  }
  return (
    <PayWindow<Tab> title={person.name} width={1080} onClose={close} busy={busy} error={error} cancel={tab === "hist" ? th("close") : t("cancel")} save={tab === "hist" ? undefined : busy ? tt("saving") : t("save")} onSave={save}
      tabs={[{ id: "pay", label: th("tabPay") }, { id: "ded", label: th("tabDed") }, { id: "hist", label: th("tabHist") }]} tab={tab} onTab={setTab}>
      {tab === "pay" && (
        <White className="max-w-2xl"><H hint={t("dialogHint", { crew: person.crew })}>{t("payOf", { name: person.name })}</H>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Lbl t={t("type")}><SelectMenu ariaLabel={t("type")} value={wt} onChange={(v) => { setDirty(true); setWt(v as CrewPerson["worker_type"]); }} options={[{ value: "employee", label: t("wt.employee") }, { value: "subcontractor", label: t("wt.subcontractor") }]} /></Lbl>
            <Lbl t={t("how")}><SelectMenu ariaLabel={t("how")} value={pt} onChange={(v) => { setDirty(true); setPt(v); }} options={[{ value: "per_job", label: t("pt.per_job") }, { value: "hourly", label: t("pt.hourly") }, { value: "percent", label: t("pt.percent") }]} /></Lbl>
            <Lbl t={pt === "per_job" ? t("generalPerJob") : pt === "hourly" ? t("perHourLabel") : t("pctLabel")}><NumBox value={rate} onChange={(v) => { setDirty(true); setRate(v); }} label={t("how")} pre={pt === "percent" ? undefined : "$"} suf={pt === "percent" ? "%" : undefined} w="w-full" /></Lbl>
          </div>
          {pt === "per_job" && jobTypes.length > 0 && <div className="mt-4"><H hint={t("byTypeHint")}>{t("byType")}</H>
            {jobTypes.map((j) => <div key={j.id} className="flex items-center justify-between gap-3 border-t border-slate-100 py-1.5"><span className="min-w-0 truncate">{j.name}</span><NumBox value={types[j.id] ?? ""} onChange={(v) => { setDirty(true); setTypes((m) => ({ ...m, [j.id]: v })); }} label={j.name} pre="$" /></div>)}</div>}
        </White>)}
      <div className={tab === "ded" ? "" : "hidden"}><DeductionsTab ref={ded} companyId={companyId} userId={person.id} pay={pay} isSub={wt === "subcontractor"} /></div>
      {tab === "hist" && <HistoryTab co={pay.co} userId={person.id} isSub={wt === "subcontractor"} name={person.name} />}
    </PayWindow>
  );
}

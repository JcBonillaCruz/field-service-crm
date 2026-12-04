"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";

// =====================================================================
// Paso 7.6c · Equipo: la gente de cuadrilla que NO usa la app también está aquí, con su pago.
// Se agregan en Trabajos → Cuadrillas; aquí el dueño o el manager ponen cómo se les paga
// (por hora, % o por trabajo) y, si es por trabajo, cuánto por cada tipo de trabajo (siempre van en cuadrilla).
// =====================================================================
export type CrewPerson = {
  id: string; name: string; phone: string | null; crew: string; color: string;
  worker_type: "employee" | "subcontractor"; pay_type: "hourly" | "per_job" | "percent" | null; pay_rate: number | null;
  type_rates: Record<string, number>;
};
type JT = { id: string; name: string };

export default function CrewPeople({ companyId, people, jobTypes, canPay }: { companyId: string; people: CrewPerson[]; jobTypes: JT[]; canPay: boolean }) {
  const t = useTranslations("crewPeople");
  const router = useRouter();
  const [edit, setEdit] = useState<CrewPerson | null>(null);
  if (!people.length) return null;
  const money = (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v);
  const payText = (p: CrewPerson) => !p.pay_type || p.pay_rate == null ? t("noPay")
    : p.pay_type === "hourly" ? t("perHour", { amt: money(p.pay_rate) }) : p.pay_type === "percent" ? t("pct", { n: p.pay_rate })
      : `${t("perJob", { amt: money(p.pay_rate) })}${Object.keys(p.type_rates).length ? ` · ${t("nTypes", { n: Object.keys(p.type_rates).length })}` : ""}`;

  return (
    <section className="mx-3 mb-6 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:mx-6">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 px-4 py-3 lg:px-5">
        <div>
          <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("title")} <span className="font-normal text-slate-400">· {people.length}</span></p>
          <p className="text-[12.5px] text-slate-500">{t("hint")}</p>
        </div>
        <Link prefetch={false} href="/dashboard/jobs/crews" className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("manage")}</Link>
      </div>
      <ul className="divide-y divide-slate-100">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 lg:px-5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-600">
              {p.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{p.name}</span>
              <span className="flex items-center gap-1.5 truncate text-[12px] text-slate-400">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />{t("crewOf", { crew: p.crew })} · {t(`wt.${p.worker_type}`)}{p.phone ? ` · ${p.phone}` : ""}
              </span>
            </span>
            {canPay && <span className={`text-[13px] font-medium ${p.pay_type ? "text-slate-600" : "text-[#b45309]"}`}>{payText(p)}</span>}
            {canPay && <button type="button" onClick={() => setEdit(p)} className="h-8 whitespace-nowrap rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-[#0f766e] hover:border-[#14a39a]">{t("editPay")}</button>}
          </li>
        ))}
      </ul>
      {edit && <PayDialog companyId={companyId} person={edit} jobTypes={jobTypes} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}
    </section>
  );
}

function PayDialog({ companyId, person, jobTypes, onClose, onSaved }: { companyId: string; person: CrewPerson; jobTypes: JT[]; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("crewPeople");
  const [wt, setWt] = useState(person.worker_type);
  const [pt, setPt] = useState<string>(person.pay_type ?? "per_job");
  const [rate, setRate] = useState(person.pay_rate != null ? String(person.pay_rate) : "");
  const [types, setTypes] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(person.type_rates).map(([k, v]) => [k, String(v)])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inp = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[14px] outline-none focus:border-[#0f766e] focus:bg-white";

  async function save() {
    const r = rate.trim() === "" ? null : Number(rate);
    if (r !== null && (!Number.isFinite(r) || r < 0 || (pt === "percent" && r > 100))) return setErr(t("eRate"));
    setBusy(true); setErr("");
    const sb = createClient();
    const a = await sb.from("crew_member_pay").upsert({ member_id: person.id, company_id: companyId, worker_type: wt, pay_type: r == null ? null : pt, pay_rate: r, updated_at: new Date().toISOString() });
    if (a.error) { setBusy(false); return setErr(t("eSave")); }
    const del = await sb.from("crew_member_job_rates").delete().eq("member_id", person.id);
    const rows = pt === "per_job" ? Object.entries(types).filter(([, v]) => v.trim() !== "" && Number(v) >= 0).map(([job_type_id, v]) => ({ company_id: companyId, member_id: person.id, job_type_id, amount: Number(v) })) : [];
    if (!del.error && rows.length) {
      const b = await sb.from("crew_member_job_rates").insert(rows);
      if (b.error) { setBusy(false); return setErr(t("eSave")); }
    }
    setBusy(false); onSaved();
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#0b1f3a]/45 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t("payOf", { name: person.name })} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <p className="text-[17px] font-semibold text-[#0b1f3a]">{t("payOf", { name: person.name })}</p>
        <p className="mt-0.5 text-[13px] text-slate-500">{t("dialogHint", { crew: person.crew })}</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{t("type")}</p>
            <SelectMenu ariaLabel={t("type")} value={wt} onChange={(v) => setWt(v as CrewPerson["worker_type"])} options={[{ value: "employee", label: t("wt.employee") }, { value: "subcontractor", label: t("wt.subcontractor") }]} /></div>
          <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{t("how")}</p>
            <SelectMenu ariaLabel={t("how")} value={pt} onChange={setPt} options={[{ value: "per_job", label: t("pt.per_job") }, { value: "hourly", label: t("pt.hourly") }, { value: "percent", label: t("pt.percent") }]} /></div>
        </div>
        <div className="mt-3"><p className="mb-1 text-[12.5px] font-medium text-slate-500">{pt === "per_job" ? t("generalPerJob") : pt === "hourly" ? t("perHourLabel") : t("pctLabel")}</p>
          <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" className={inp} /></div>
        {pt === "per_job" && jobTypes.length > 0 && (
          <div className="mt-4">
            <p className="text-[13.5px] font-semibold text-[#0b1f3a]">{t("byType")}</p>
            <p className="text-[12px] text-slate-500">{t("byTypeHint")}</p>
            <ul className="mt-2 space-y-1.5">
              {jobTypes.map((jt) => (
                <li key={jt.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2">
                  <span className="truncate text-[13.5px] text-[#0b1f3a]">{jt.name}</span>
                  <span className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">$</span>
                    <input inputMode="decimal" value={types[jt.id] ?? ""} onChange={(e) => setTypes((m) => ({ ...m, [jt.id]: e.target.value.replace(/[^\d.]/g, "") }))} placeholder={rate || "0"} className={`${inp} h-9 pl-6`} aria-label={jt.name} /></span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {err && <p role="alert" className="mt-3 text-[13px] text-[#be123c]">{err}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="h-10 whitespace-nowrap rounded-lg border border-slate-200 px-4 text-[14px] font-semibold text-slate-600">{t("cancel")}</button>
          <button type="button" onClick={save} disabled={busy} className="h-10 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[14px] font-semibold text-white disabled:opacity-60">{t("save")}</button>
        </div>
      </div>
    </div>
  );
}

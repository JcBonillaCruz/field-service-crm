"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { setCurrentCompany } from "@/lib/types";
import { MODULE_ICON, moduleOf } from "@/lib/admin-data";
import AdminIcon from "@/components/admin/AdminIcon";
import CreateCompanyForm from "@/components/CreateCompanyForm";

type Demo = { id: string; name: string; industry: string | null; customers: number; jobs: number; invoices: number };
const MODULES = [
  { key: "hvac", industry: "HVAC", status: "ready" },
  { key: "cleaning", industry: "Residential cleaning", status: "building" },
  { key: "restoration", industry: "Water damage restoration", status: "planned" },
  { key: "construction", industry: "Remodeling", status: "building" },
  // Paso M.0: módulos nuevos (en construcción en beta)
  { key: "plumbing", industry: "Plumbing", status: "building" },
  { key: "electrical", industry: "Electrical", status: "planned" },
  { key: "pool", industry: "Pool cleaning & maintenance", status: "building" },
  { key: "landscaping", industry: "Landscaping", status: "planned" },
  { key: "general", industry: "Other", status: "ready" },
] as const;

export default function LabPanel({ demos, openBase = "" }: { demos: Demo[]; openBase?: string }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  // Con la ventana abierta, nada de atrás se mueve
  useEffect(() => {
    if (!creating) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [creating]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState<string | null>(null);

  async function call(body: Record<string, unknown>) {
    setBusy(true); setErr(null);
    const r = await fetch("/api/admin/lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(j.error || t("error")); return null; }
    router.refresh();
    return j as { id?: string };
  }
  // Paso 7.2: si estás viendo los datos de la beta desde producción, la demo se abre en beta.brightproapp.com
  function open(id: string) {
    if (openBase) { window.open(`${openBase}/switch?company=${id}`, "_blank", "noopener"); return; }
    setCurrentCompany(id); window.location.assign("/dashboard");
  }
  const badge = (s: string) => s === "ready" ? "bg-[#e9f7f4] text-[#0f766e]" : s === "building" ? "bg-[#fff1e8] text-[#c2571f]" : "bg-slate-100 text-slate-500";

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {MODULES.map((m) => (
          <div key={m.key} className="rounded-[14px] border border-[#e6e9ed] bg-white transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgba(11,31,58,0.07)] p-4">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50 text-[#0b1f3a]"><AdminIcon name={MODULE_ICON[m.key]} size={22} /></span>
              <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${badge(m.status)}`}>{t(`modStatus.${m.status}`)}</span>
            </div>
            <p className="mt-3 font-semibold">{t(`mod.${m.key}`)}</p>
            <p className="mt-0.5 text-[13px] text-slate-500">{t(`modHint.${m.key}`)}</p>
          </div>
        ))}
      </div>

      <section className="flex flex-wrap items-center gap-4 rounded-[14px] border border-[#e6e9ed] bg-white p-5">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold"><AdminIcon name="plus" size={18} className="text-slate-400" />{t("newDemo")}</h2>
          <p className="mt-1 text-[13px] text-slate-500">{t("newDemoSub")}</p>
          <p className="mt-0.5 text-[12.5px] text-slate-500">{t("demoHint")}</p>
        </div>
        <button type="button" onClick={() => setCreating(true)}
          className="flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-[14px] font-semibold text-white transition-transform hover:-translate-y-px hover:bg-[#152b4d]"><AdminIcon name="plus" size={16} />{t("newDemoBtn")}</button>
        {err && <p className="w-full text-[13.5px] font-medium text-red-600">{err}</p>}
      </section>

      {/* Paso C.0b: la empresa de prueba se crea con los mismos pasos que ve un cliente recién registrado */}
      {creating && (
        <div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto overscroll-contain bg-[#0b1f3a]/45 px-4 py-8 sm:items-center" role="dialog" aria-modal="true" aria-label={t("newDemo")}>
          <div className="relative w-full max-w-4xl rounded-3xl bg-[#f7f9fa] p-5 shadow-[0_24px_60px_rgba(11,31,58,0.25)] animate-[bp-pop-in_0.25s_ease-out] sm:p-10">
            <button type="button" onClick={() => setCreating(false)} aria-label={t("x.cancel")}
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition-all hover:rotate-90 hover:bg-red-50 hover:text-red-600">
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
            </button>
            <p className="text-[13px] font-semibold uppercase tracking-wide text-[#0f766e]">{t("demoWelcome")}</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#0b1f3a] sm:text-[30px]">{t("demoTitle")}</h2>
            <div className="mt-6 rounded-2xl bg-white p-5 shadow-[0_12px_40px_rgba(15,40,60,0.07)] sm:p-10">
              <CreateCompanyForm demo onCancel={() => setCreating(false)}
                onDemoCreated={(id) => { setCreating(false); router.refresh(); open(id); }} />
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {demos.map((d) => (
          <div key={d.id} className="rounded-[14px] border border-[#e6e9ed] bg-white transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgba(11,31,58,0.07)] p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fff1e8] text-[#e8713a]"><AdminIcon name={MODULE_ICON[moduleOf(d.industry)]} size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-semibold">{d.name}</p>
                <p className="text-[13px] text-slate-500">{t("usageShort", { c: d.customers, j: d.jobs, i: d.invoices })}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-[3px] rounded-[10px] bg-[#f1f3f5] p-[3px]">
              {MODULES.map((m) => {
                const on = moduleOf(d.industry) === m.key;
                return (
                  <button key={m.key} type="button" disabled={busy || on} onClick={() => call({ action: "industry", id: d.id, industry: m.industry })}
                    className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[12px] font-semibold transition-colors ${on ? "bg-white text-[#0f766e] shadow-[0_1px_2px_rgba(11,31,58,0.1)]" : "text-[#5b6675] hover:text-[#0b1f3a]"}`}>
                    <AdminIcon name={MODULE_ICON[m.key]} size={15} />{t(`mod.${m.key}`)}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => open(d.id)} className="flex flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#0b1f3a] px-3 py-2 text-[13px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#152b4d]"><AdminIcon name="open" size={16} />{t("openDemo")}</button>
              {del === d.id ? (
                <span className="flex items-center gap-1.5">
                  <button type="button" disabled={busy} onClick={() => { setDel(null); call({ action: "delete", id: d.id }); }} className="whitespace-nowrap rounded-[10px] bg-red-600 px-3 py-2.5 text-[13px] font-bold text-white hover:bg-red-700">{t("deleteDemo")}</button>
                  <button type="button" onClick={() => setDel(null)} className="whitespace-nowrap rounded-[10px] border border-slate-200 px-3 py-2.5 text-[13px] font-semibold">{t("x.cancel")}</button>
                </span>
              ) : <button type="button" disabled={busy} onClick={() => setDel(d.id)} aria-label={t("deleteDemo")} title={t("confirmDeleteDemo")}
                className="flex items-center justify-center rounded-xl border border-slate-200 px-3 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"><AdminIcon name="trash" size={17} /></button>}
            </div>
          </div>
        ))}
        {demos.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center text-[14.5px] text-slate-500 lg:col-span-2">{t("noDemos")}</p>}
      </div>
    </div>
  );
}

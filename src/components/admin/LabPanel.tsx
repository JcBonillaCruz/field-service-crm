"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { setCurrentCompany } from "@/lib/types";
import { MODULE_ICON, moduleOf } from "@/lib/admin-data";
import AdminIcon from "@/components/admin/AdminIcon";
import SelectMenu from "@/components/ui/SelectMenu";

type Demo = { id: string; name: string; industry: string | null; customers: number; jobs: number; invoices: number };
const MODULES = [
  { key: "hvac", industry: "HVAC", status: "ready" },
  { key: "cleaning", industry: "Residential cleaning", status: "building" },
  { key: "restoration", industry: "Water damage restoration", status: "planned" },
  { key: "general", industry: "General contractor", status: "ready" },
] as const;

export default function LabPanel({ demos, openBase = "" }: { demos: Demo[]; openBase?: string }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [name, setName] = useState("");
  const [mod, setMod] = useState<string>("HVAC");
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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

      <section className="rounded-[14px] border border-[#e6e9ed] bg-white transition-all p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><AdminIcon name="plus" size={18} className="text-slate-400" />{t("newDemo")}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="h-10 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 text-[14.5px] outline-none focus:border-[#14a39a]" placeholder={t("demoNamePh")} value={name} onChange={(e) => setName(e.target.value)} />
          <div className="w-52"><SelectMenu value={mod} onChange={setMod} ariaLabel={t("module")} options={MODULES.map((m) => ({ value: m.industry, label: t(`mod.${m.key}`) }))} /></div>
          <button type="button" disabled={busy || !name.trim()} onClick={async () => { if (await call({ action: "create", name, industry: mod })) setName(""); }}
            className="flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#0f766e] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#0c5f59] disabled:opacity-50"><AdminIcon name="plus" size={16} />{t("createDemo")}</button>
        </div>
        <p className="mt-2 text-[12.5px] text-slate-500">{t("demoHint")}</p>
        {err && <p className="mt-2 text-[13.5px] font-medium text-red-600">{err}</p>}
      </section>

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
            <div className="mt-3 grid grid-cols-2 gap-[3px] rounded-[10px] bg-[#f1f3f5] p-[3px]">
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
              <button type="button" onClick={() => open(d.id)} className="flex flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#0f766e] px-3 py-2 text-[13px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#0c5f59]"><AdminIcon name="open" size={16} />{t("openDemo")}</button>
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

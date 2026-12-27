"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useCompanyModule } from "@/components/module-ctx";
import ReportGallery, { ReportPaper } from "@/components/jobs/report/ReportTemplates";
import { JobSettings } from "@/lib/jobs";
import { SRTemplate, SR_TEMPLATES, tplColors } from "@/lib/service-report-pdf";
import { SRShow, logoBytes, normalizeSROptions } from "@/lib/service-report";

// =====================================================================
// Paso 7.7 · Ajustes de Trabajos → Reporte para el cliente
// Lo de fábrica de la empresa: plantilla, color y qué secciones salen encendidas en cada trabajo nuevo,
// un mensaje fijo, y si "Incluir el reporte" sale marcado al mandar la factura por correo.
// Cada trabajo puede cambiarlo en su propio estudio del reporte (y ahí queda su historial).
// =====================================================================
const SWATCHES = ["#0f766e", "#15803d", "#0369a1", "#1d4ed8", "#1e3a8a", "#6d28d9", "#be185d", "#c2410c", "#b45309", "#1f2937"];
const KEYS: (keyof SRShow)[] = ["reason", "arrival", "checklist", "checklistWho", "forms", "items", "equipment", "notes", "final", "signature", "photos"];

function Toggle({ on, onChange, label, text }: { on: boolean; onChange: (v: boolean) => void; label: string; text?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2.5">
      <span className="min-w-0"><span className="block text-[14px] font-medium text-[#0b1f3a]">{label}</span>{text && <span className="block text-[12.5px] text-slate-500">{text}</span>}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export default function ReportDefaultsSettings({ s, patch, cleaning }: { s: JobSettings; patch: (p: Partial<JobSettings>) => void; cleaning: boolean }) {
  const T = useTranslations("srDefaults");
  const tS = useTranslations("srStudio");
  const mod = useCompanyModule();
  const lang = useLocale() === "es" ? "es" as const : "en" as const;
  // Paso P.3: nombre, datos y logo de la compañía para que la muestra se vea como saldrá
  const [open, setOpen] = useState(false);
  const [company, setCompany] = useState<{ name: string; lines: string[]; logo: Uint8Array | null }>({ name: "", lines: [], logo: null });
  useEffect(() => {
    let alive = true;
    const sb = createClient();
    Promise.all([sb.from("companies").select("name").eq("id", s.company_id).maybeSingle(), sb.from("sales_prefs").select("org_info").eq("company_id", s.company_id).maybeSingle(), logoBytes(s.company_id)]).then(([co, pr, logo]) => {
      const o = (pr.data?.org_info ?? {}) as { phone?: string; email?: string; website?: string; address?: string };
      if (alive) setCompany({ name: (co.data?.name as string | undefined) ?? "", lines: [o.phone, o.email, o.website, o.address].filter((x): x is string => Boolean(x?.trim())), logo });
    }, () => undefined);
    return () => { alive = false; };
  }, [s.company_id]);
  const sample = useMemo(() => ({ company, lang, mod }), [company, lang, mod]);
  const cur = normalizeSROptions((s.report_defaults ?? null) as never);
  const save = (p: Partial<{ template: SRTemplate; brand: string | null; show: SRShow; message: string }>) => {
    const next = { template: cur.template, brand: cur.brand, show: cur.show, message: cur.message, ...p };
    patch({ report_defaults: next });
  };
  const keys = KEYS.filter((k) => cleaning ? !["forms", "equipment"].includes(k) : !["arrival", "final", "signature"].includes(k));
  const card = "rounded-2xl border border-slate-200 bg-white";
  return (
    <>
      <section className={`${card} px-5 py-2`}>
        <Toggle on={Boolean(s.report_with_invoice)} onChange={(v) => patch({ report_with_invoice: v })} label={T("withInvoice")} text={T("withInvoiceText")} />
      </section>

      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("look")}</h2>
        <p className="text-[13px] text-slate-500">{T("lookText")}</p>
        <div className="mt-4 space-y-5">
          <div><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{tS("color")}</span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => save({ brand: null })} aria-pressed={!cur.brand}
                className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-semibold ${!cur.brand ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-slate-600"}`}>
                <span className="h-3.5 w-3.5 rounded-full" style={{ background: tplColors(cur.template, null).primary }} />{tS("colorAuto")}</button>
              {SWATCHES.map((c) => (
                <button key={c} type="button" onClick={() => save({ brand: c })} aria-label={c} aria-pressed={cur.brand === c}
                  className={`h-7 w-7 rounded-full transition-transform hover:scale-110 ${cur.brand === c ? "ring-2 ring-offset-2 ring-[#0b1f3a]" : ""}`} style={{ background: c }} />
              ))}
            </div>
          </div>
          {/* Paso P.4: el diseño actual y el botón que abre la misma galería de las plantillas PDF */}
          <div className="flex flex-wrap items-center gap-5 rounded-xl bg-[#f6f8f9] p-4">
            <button type="button" onClick={() => setOpen(true)} aria-label={T("choose")} className="block w-[150px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white transition-colors hover:border-[#0f766e]">
              <ReportPaper t={cur.template} brand={cur.brand} name={company.name} lang={lang} mod={mod} /></button>
            <div className="min-w-0">
              <p className="text-[13px] text-slate-500">{T("now")}</p>
              <p className="text-[18px] font-semibold text-[#0b1f3a]">{tS(`tpl.${cur.template}`)}</p>
              <button type="button" onClick={() => setOpen(true)} className="mt-3 min-h-[42px] rounded-xl bg-[#0b1f3a] px-5 text-[14.5px] font-semibold text-white hover:bg-[#152b4d]">{T("seeAll", { n: SR_TEMPLATES.length })}</button>
            </div>
          </div>
          {open && <ReportGallery value={cur.template} brand={cur.brand} show={cur.show} message={cur.message} cleaning={cleaning} sample={sample} onPick={(v) => save({ template: v })} onClose={() => setOpen(false)} />}
        </div>
      </section>

      <section className={`${card} px-5 pt-4`}>
        <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{tS("include")}</h2>
        <p className="text-[13px] text-slate-500">{T("includeText")}</p>
        <div className="divide-y divide-slate-100">
          {keys.map((k) => (
            <Toggle key={k} on={cur.show[k]} onChange={(v) => save({ show: { ...cur.show, [k]: v } })}
              label={k === "checklistWho" ? tS("checklistWho") : tS(`s.${k}` as never)} />
          ))}
          <div className="py-3">
            <Toggle on={cur.show.message} onChange={(v) => save({ show: { ...cur.show, message: v } })} label={tS("s.message")} text={T("messageText")} />
            {cur.show.message && (
              <textarea key={cur.message} defaultValue={cur.message} rows={3} placeholder={tS("messagePh")}
                onBlur={(e) => { if (e.target.value !== cur.message) save({ message: e.target.value }); }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[14px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white" />
            )}
          </div>
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-3 px-1">
        <p className="mr-auto text-[12.5px] text-slate-500">{T("note")}</p>
        <button type="button" onClick={() => patch({ report_defaults: null })}
          className="whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold text-slate-500 hover:bg-white">{T("reset")}</button>
      </div>
    </>
  );
}

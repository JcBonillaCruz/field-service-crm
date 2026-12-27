"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { bustCache } from "@/lib/cache-client";
import { QuoteSettings } from "@/lib/sales";
import { FOLLOWUP_CHOICES, followupDays } from "@/lib/pipeline";
import SelectMenu from "@/components/ui/SelectMenu";

// =====================================================================
// Paso 11.6 · Ajustes del seguimiento automático (ventana flotante).
// Se guarda en sales_prefs.quote_settings → followup_on, followup_days (1 a 3 correos).
// =====================================================================
export default function PipelineSettings({ companyId, settings, onClose, onSaved }: {
  companyId: string; settings: QuoteSettings; onClose: () => void; onSaved: (s: QuoteSettings) => void;
}) {
  const t = useTranslations("pipeline");
  const tc = useTranslations("common");
  const start = followupDays(settings);
  const [on, setOn] = useState(settings.followup_on === true);
  const [d1, setD1] = useState(String(start[0]));
  const [d2, setD2] = useState(start[1] ? String(start[1]) : "");
  const [d3, setD3] = useState(start[2] ? String(start[2]) : "");
  const [lang, setLang] = useState<"es" | "en">("es");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const opt = (min: number) => FOLLOWUP_CHOICES.filter((n) => n > min).map((n) => ({ value: String(n), label: t("daysAfter", { n }) }));
  const days = [d1, d2, d3].map(Number).filter((n) => n > 0);
  const dirty = on !== (settings.followup_on === true) || days.join() !== start.join();

  async function save() {
    setSaving(true); setErr("");
    const sb = createClient();
    // Se mezcla con lo que ya hay (no se pierden los demás ajustes de cotizaciones)
    const { data: cur } = await sb.from("sales_prefs").select("quote_settings").eq("company_id", companyId).maybeSingle();
    const next: QuoteSettings = { ...((cur?.quote_settings as QuoteSettings | null) ?? settings), followup_on: on, followup_days: days };
    const { error } = cur
      ? await sb.from("sales_prefs").update({ quote_settings: next, updated_at: new Date().toISOString() }).eq("company_id", companyId)
      : await sb.from("sales_prefs").insert({ company_id: companyId, quote_settings: next });
    setSaving(false);
    if (error) return setErr(t("eSave"));
    await bustCache("prefs");
    onSaved({ ...settings, ...next });
  }

  const preview = lang === "es"
    ? { subject: t("pvSubjectEs"), body: t("pvBodyEs") }
    : { subject: t("pvSubjectEn"), body: t("pvBodyEn") };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0b1f3a]/35 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[92vh] w-full max-w-[560px] flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="text-[15.5px] font-semibold text-[#0b1f3a]">{t("setTitle")}</div>
            <div className="text-[12.5px] text-slate-500">{t("setIntro")}</div>
          </div>
          {dirty && <button type="button" onClick={save} disabled={saving || !days.length} className="h-9 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-50">{saving ? tc("loading") : tc("save")}</button>}
          <button type="button" onClick={onClose} aria-label={tc("close")} className="group flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-500">
            <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5">
            <span className="flex-1">
              <span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{t("setOn")}</span>
              <span className="mt-0.5 block text-[12.5px] text-slate-500">{t("setOnHint")}</span>
            </span>
            <input type="checkbox" className="sr-only" checked={on} onChange={(e) => setOn(e.target.checked)} />
            <span className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </label>

          <div className={`space-y-3 transition-opacity ${on ? "" : "opacity-50"}`}>
            <Row label={t("first")}><SelectMenu value={d1} onChange={(v) => { setD1(v); if (Number(d2) <= Number(v)) { setD2(""); setD3(""); } }} options={opt(0)} /></Row>
            <Row label={t("second")}><SelectMenu value={d2} onChange={(v) => { setD2(v); if (!v || Number(d3) <= Number(v)) setD3(""); }} options={[{ value: "", label: t("dontSend") }, ...opt(Number(d1))]} /></Row>
            {d2 && <Row label={t("third")}><SelectMenu value={d3} onChange={setD3} options={[{ value: "", label: t("dontSend") }, ...opt(Number(d2))]} /></Row>}
            <ul className="space-y-1 rounded-xl bg-[#f8fafb] px-3.5 py-3 text-[12.5px] text-slate-600">
              <li>• {t("rule1")}</li>
              <li>• {t("rule2")}</li>
              <li>• {t("rule3")}</li>
            </ul>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#0b1f3a]">{t("preview")}</span>
              <div className="flex gap-3 text-[12.5px]">
                {(["es", "en"] as const).map((l) => (
                  <label key={l} className="flex cursor-pointer items-center gap-1.5">
                    <span className={`h-3.5 w-3.5 rounded-full border-2 ${lang === l ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300"}`} />
                    <input type="radio" className="sr-only" checked={lang === l} onChange={() => setLang(l)} />{l === "es" ? "Español" : "English"}
                  </label>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3.5 text-[13px]">
              <div className="font-semibold text-[#0b1f3a]">{preview.subject}</div>
              <p className="mt-2 whitespace-pre-line text-slate-600">{preview.body}</p>
            </div>
            <p className="mt-2 text-[12px] text-slate-500">{t("previewHint")}</p>
          </div>
          {err && <p className="text-[13px] text-red-600">{err}</p>}
        </div>
      </div>
    </div>, document.body);
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-3">
      <span className="text-[13.5px] text-slate-700">{label}</span>
      {children}
    </div>
  );
}

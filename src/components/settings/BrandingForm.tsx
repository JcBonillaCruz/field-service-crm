"use client";

import { useCompanyModule } from "@/components/module-ctx";
import { licenseExample } from "@/lib/admin-data";
import { bustCache } from "@/lib/cache-client";
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { SalesDoc, SalesLine, SalesPrefs, docStatus, pdfOf } from "@/lib/sales";
import DocPaper from "@/components/sales/DocPaper";
import { useLocale } from "next-intl";
import { inputClass } from "@/components/customers/ui";
import { btnGhost, btnPrimary } from "@/components/sales/SalesBits";
import AddressLine from "@/components/AddressLine";

const SWATCHES = ["#1a2744", "#e8713a", "#0f766e", "#2563eb", "#7c3aed", "#be123c", "#2f3437", "#15803d"];

// Branding: logo, datos de la compañía y color de los documentos
export default function BrandingForm({ companyId, prefs, company, sample, sampleLines }: {
  companyId: string; prefs: SalesPrefs; company: string; sample: SalesDoc; sampleLines: SalesLine[];
}) {
  const t = useTranslations("branding");
  const mod = useCompanyModule();
  const lang = useLocale() === "es" ? "es" : "en";
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [logo, setLogo] = useState(prefs.logo_url);
  const [org, setOrg] = useState(prefs.org_info ?? {});
  const pdf = pdfOf(prefs.pdf_settings);
  const [accent, setAccent] = useState(prefs.pdf_settings.accent || "");
  const [footer, setFooter] = useState(pdf.footer_text);
  // C.4f: marca blanca (quien paga un plan): quitar "Powered by BrightPro" y poner su logo en el pie
  const white = prefs.white_label;
  const [powered, setPowered] = useState(Boolean(pdf.show_powered));
  const [footLogo, setFootLogo] = useState(Boolean(pdf.footer_logo));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);

  async function upload(f?: File) {
    if (!f) return;
    if (!["image/png", "image/jpeg"].includes(f.type)) return setMsg(t("eType"));
    if (f.size > 2 * 1024 * 1024) return setMsg(t("eSize"));
    setBusy(true);
    const s = createClient();
    const path = `${companyId}/logo-${Date.now()}.${f.type === "image/png" ? "png" : "jpg"}`;
    const { error } = await s.storage.from("org-logos").upload(path, f, { upsert: true });
    setBusy(false);
    if (error) return setMsg(t("eUpload"));
    setLogo(s.storage.from("org-logos").getPublicUrl(path).data.publicUrl); setMsg("");
  }
  async function save() {
    if (accent && !/^#[0-9a-f]{6}$/i.test(accent)) return setMsg(t("eColor"));
    setBusy(true); setMsg(""); setOk(false);
    const { error } = await createClient().from("sales_prefs").upsert({
      company_id: companyId, logo_url: logo, org_info: org, pdf_settings: { ...prefs.pdf_settings, accent, footer_text: footer, ...(white ? { show_powered: powered, footer_logo: footLogo } : {}) }, updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) return setMsg(t("eSave"));
    setOk(true); setMsg(t("saved")); await bustCache("prefs"); router.refresh();
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f6f8f9] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[1400px]">
        <Link prefetch={false} href="/dashboard/settings" className="text-[13px] font-medium text-[#0f766e] hover:underline">← {t("all")}</Link>
        <h1 className="mb-1 mt-1 text-2xl font-semibold text-[#0b1f3a]">{t("title")}</h1>
        <p className="mb-6 text-[15px] text-slate-500">{t("subtitle")}</p>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <p className="mb-2 font-semibold text-[#0b1f3a]">{t("logo")}</p>
              <div className="flex flex-wrap items-center gap-5">
                <div className="flex h-28 w-56 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {logo ? <img src={logo} alt="Logo" className="max-h-full max-w-full object-contain p-2" /> : <span className="text-sm text-slate-400">{t("noLogo")}</span>}
                </div>
                <div className="space-y-1.5">
                  <input ref={file} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" onClick={() => file.current?.click()} disabled={busy} className={btnGhost}>{logo ? t("change") : t("upload")}</button>
                  {logo && <button type="button" onClick={() => setLogo(null)} className="block text-sm text-red-600 hover:underline">{t("remove")}</button>}
                  <p className="text-[12px] text-slate-500">{t("logoHint")}</p>
                </div>
              </div>
            </div>
            <div>
              <p className="mb-2 font-semibold text-[#0b1f3a]">{t("address")}</p>
              {/* C.4f: cada campo con su nombre arriba (antes no decían qué poner) */}
              <div className="space-y-3">
                <label className="block"><span className="mb-1 block text-[13px] font-medium text-slate-600">{t("lAddress")}</span>
                  <AddressLine value={org.address ?? ""} onChange={(v) => setOrg({ ...org, address: v })} placeholder={t("addrPh")} className={inputClass} /></label>
                <label className="block"><span className="mb-1 block text-[13px] font-medium text-slate-600">{t("lPhone")}</span>
                  <input type="tel" value={org.phone ?? ""} onChange={(e) => setOrg({ ...org, phone: e.target.value })} placeholder="(469) 555-0100" className={inputClass} /></label>
                <label className="block"><span className="mb-1 block text-[13px] font-medium text-slate-600">{t("lEmail")}</span>
                  <input type="email" value={org.email ?? ""} onChange={(e) => setOrg({ ...org, email: e.target.value })} placeholder="info@yourcompany.com" className={inputClass} /></label>
                <label className="block"><span className="mb-1 block text-[13px] font-medium text-slate-600">{t("lWeb")}</span>
                  <input value={org.website ?? ""} onChange={(e) => setOrg({ ...org, website: e.target.value })} placeholder="yourcompany.com" className={inputClass} /></label>
              </div>
            </div>
            <div>
              <p className="mb-2 font-semibold text-[#0b1f3a]">{t("color")}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setAccent("")} className={`rounded-full border px-3 py-1.5 text-sm ${!accent ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-slate-600"}`}>{t("tplColor")}</button>
                {SWATCHES.map((c) => <button key={c} type="button" onClick={() => setAccent(c)} aria-label={c} className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${accent.toLowerCase() === c ? "border-[#0b1f3a] ring-2 ring-white ring-offset-2 ring-offset-[#0b1f3a]" : "border-white shadow"}`} style={{ background: c }} />)}
                <input value={accent} onChange={(e) => setAccent(e.target.value.slice(0, 7))} placeholder="#1a2744" className={`${inputClass} !w-28`} />
              </div>
            </div>
            <div>
              <p className="mb-2 font-semibold text-[#0b1f3a]">{t("footer")}</p>
              <input value={footer} onChange={(e) => setFooter(e.target.value.slice(0, 140))} placeholder={t("footerPh", { lic: licenseExample(mod) })} className={inputClass} />
              {!white && <p className="mt-1 text-[12px] text-slate-500">{t("powered")}</p>}
            </div>
            {/* C.4f: marca blanca */}
            <div className={`rounded-xl border-[1.5px] p-4 ${white ? "border-[#14a39a]" : "border-[#e8713a]"}`}>
              <p className="font-semibold text-[#0b1f3a]">{t("wlTitle")} <span className={`ml-1 text-[12px] font-bold ${white ? "text-[#0f766e]" : "text-[#c2410c]"}`}>{white ? t("wlOn") : t("wlOff")}</span></p>
              {white ? (
                <div className="mt-2 space-y-2.5 text-[14px] text-slate-700">
                  <p className="text-[13px] text-slate-500">{t("wlOnText")}</p>
                  <div role="radiogroup" aria-label={t("wlTitle")} className="grid gap-2 sm:grid-cols-2">
                    {([[false, "wlHide", "wlHideSub"], [true, "wlKeep", "wlKeepSub"]] as const).map(([v, a, b]) => (
                      <button key={a} type="button" role="radio" aria-checked={powered === v} onClick={() => setPowered(v)}
                        className={`rounded-xl border p-3 text-left transition-colors ${powered === v ? "border-[#0f766e] bg-[#f3fbf8] ring-1 ring-[#0f766e]" : "border-slate-200 hover:border-slate-300"}`}>
                        <span className="block font-semibold text-[#0b1f3a]">{t(a)}</span><span className="mt-0.5 block text-[12.5px] text-slate-500">{t(b)}</span></button>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center gap-2.5"><input type="checkbox" checked={footLogo} onChange={(e) => setFootLogo(e.target.checked)} className="h-4 w-4 accent-[#0f766e]" />{t("wlLogo")}{!logo && <span className="text-[12px] text-slate-400">· {t("wlNeedLogo")}</span>}</label>
                </div>
              ) : (
                <div className="mt-1.5 text-[13px] text-slate-600">
                  <p>{t("wlOffText")}</p>
                  <Link prefetch={false} href="/dashboard/billing" className="mt-1 inline-block font-semibold text-[#0f766e] hover:underline">{t("wlPlans")} →</Link>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
              <button type="button" onClick={save} disabled={busy} className={btnPrimary}>{busy ? t("saving") : t("save")}</button>
              <Link prefetch={false} href="/dashboard/settings/pdf-templates" className="text-sm font-medium text-[#2563eb] hover:underline">{t("choose")} →</Link>
              {msg && <p className={`text-sm ${ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg}</p>}
            </div>
          </div>
          <div className="h-fit rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-4">
            <p className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{t("preview")}</p>
            {/* C.4f: vista previa de una factura completa con tu logo, datos, color y pie de página (se actualiza mientras cambias) */}
            <Preview>
              <DocPaper doc={sample} lines={sampleLines} companyName={company} status={docStatus(sample)} lang={lang} ribbon={false} stack={false}
                prefs={{ ...prefs, logo_url: logo, org_info: org, white_label: white, pdf_settings: { ...prefs.pdf_settings, accent, footer_text: footer, show_powered: powered, footer_logo: footLogo } }} />
            </Preview>
            <p className="mt-2 text-[11.5px] text-slate-400">{t("previewHint")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// La factura se dibuja a su tamaño real (820 px) y se achica para caber en la columna
function Preview({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [h, setH] = useState(600);
  useLayoutEffect(() => {
    const el = box.current, page = inner.current; if (!el || !page) return;
    const fit = () => { const sc = el.clientWidth / 820; setScale(sc); setH(page.scrollHeight * sc); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el); ro.observe(page);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="pointer-events-none relative overflow-hidden rounded-lg border border-slate-200 bg-white" style={{ height: h }}>
      <div ref={inner} className="absolute left-0 top-0 origin-top-left" style={{ width: 820, transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
}

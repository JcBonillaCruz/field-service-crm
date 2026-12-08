"use client";

import { bustCache } from "@/lib/cache-client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { SalesPrefs, pdfOf } from "@/lib/sales";
import { tplOf } from "@/lib/pdf-templates";
import { inputClass } from "@/components/customers/ui";
import { btnGhost, btnPrimary } from "@/components/sales/SalesBits";
import AddressLine from "@/components/AddressLine";

const SWATCHES = ["#1a2744", "#e8713a", "#0f766e", "#2563eb", "#7c3aed", "#be123c", "#2f3437", "#15803d"];

// Branding: logo, datos de la compañía y color de los documentos
export default function BrandingForm({ companyId, prefs, company }: { companyId: string; prefs: SalesPrefs; company: string }) {
  const t = useTranslations("branding");
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [logo, setLogo] = useState(prefs.logo_url);
  const [org, setOrg] = useState(prefs.org_info ?? {});
  const pdf = pdfOf(prefs.pdf_settings);
  const [accent, setAccent] = useState(prefs.pdf_settings.accent || "");
  const [footer, setFooter] = useState(pdf.footer_text);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const shown = /^#[0-9a-f]{6}$/i.test(accent) ? accent : tplOf(pdf.template).accent;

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
      company_id: companyId, logo_url: logo, org_info: org, pdf_settings: { ...prefs.pdf_settings, accent, footer_text: footer }, updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) return setMsg(t("eSave"));
    setOk(true); setMsg(t("saved")); await bustCache("prefs"); router.refresh();
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f6f8f9] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[1100px]">
        <Link prefetch={false} href="/dashboard/settings" className="text-[13px] font-medium text-[#0f766e] hover:underline">← {t("all")}</Link>
        <h1 className="mb-1 mt-1 text-2xl font-semibold text-[#0b1f3a]">{t("title")}</h1>
        <p className="mb-6 text-[15px] text-slate-500">{t("subtitle")}</p>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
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
              <AddressLine value={org.address ?? ""} onChange={(v) => setOrg({ ...org, address: v })} placeholder={t("addrPh")} className={inputClass} />
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <input value={org.phone ?? ""} onChange={(e) => setOrg({ ...org, phone: e.target.value })} placeholder={t("phone")} className={inputClass} />
                <input value={org.email ?? ""} onChange={(e) => setOrg({ ...org, email: e.target.value })} placeholder={t("emailPh")} className={inputClass} />
                <input value={org.website ?? ""} onChange={(e) => setOrg({ ...org, website: e.target.value })} placeholder={t("web")} className={inputClass} />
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
              <input value={footer} onChange={(e) => setFooter(e.target.value.slice(0, 140))} placeholder={t("footerPh")} className={inputClass} />
              {!prefs.white_label && <p className="mt-1 text-[12px] text-slate-500">{t("powered")}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
              <button type="button" onClick={save} disabled={busy} className={btnPrimary}>{busy ? t("saving") : t("save")}</button>
              <Link prefetch={false} href="/dashboard/settings/pdf-templates" className="text-sm font-medium text-[#2563eb] hover:underline">{t("choose")} →</Link>
              {msg && <p className={`text-sm ${ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg}</p>}
            </div>
          </div>
          <div className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
            <p className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{t("preview")}</p>
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <div>{logo && <img src={logo} alt="" className="mb-2 max-h-14 max-w-[150px] object-contain" />}<p className="text-sm font-semibold text-[#0b1f3a]">{company}</p>
                  {org.address && <p className="whitespace-pre-line text-[11px] text-slate-500">{org.address}</p>}</div>
                <p className="text-lg font-light text-[#0b1f3a]">INVOICE</p>
              </div>
              <div className="mt-4 h-5 rounded-sm" style={{ background: shown }} />
              {[...Array(3)].map((_, i) => <div key={i} className="mt-2 h-2 rounded bg-slate-100" />)}
              <div className="mt-3 flex justify-end"><div className="h-5 w-28 rounded-sm bg-[#f5f4f3]" /></div>
              {footer && <p className="mt-4 border-t border-slate-100 pt-2 text-[10px] text-slate-400">{footer}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

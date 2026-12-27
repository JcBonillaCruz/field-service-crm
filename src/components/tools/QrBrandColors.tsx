"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { hexToCmyk } from "@/components/ui/ColorPicker";
import type { BrandColor } from "@/lib/qr-codes";

// =====================================================================
// Paso QR.2 · Colores de marca oficiales (los que manda el diseñador: HEX, RGB y CMYK).
// Se guardan por empresa; salen en "Tus colores" del selector y la hoja de imprenta usa su CMYK exacto.
// =====================================================================
const rgbToHex = (r: number, g: number, b: number) => `#${[r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
const nums = (v: string) => (v.match(/\d+(\.\d+)?/g) ?? []).map(Number);
const field = "w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[14px] focus:border-[#0f766e] focus:bg-white focus:outline-none";

export default function QrBrandColors({ companyId, colors, onChange, onApply }: {
  companyId: string; colors: BrandColor[]; onChange: (c: BrandColor[]) => void; onApply: (c: BrandColor[]) => void;
}) {
  const t = useTranslations("qr");
  const sb = useMemo(() => createClient(), []);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState(""), [hex, setHex] = useState(""), [rgb, setRgb] = useState(""), [cmyk, setCmyk] = useState("");
  const [err, setErr] = useState("");
  // El HEX manda; si no hay HEX, se saca del RGB
  const finalHex = /^#?[0-9a-f]{6}$/i.test(hex.trim()) ? `#${hex.trim().replace("#", "").toLowerCase()}` : nums(rgb).length >= 3 ? rgbToHex(nums(rgb)[0], nums(rgb)[1], nums(rgb)[2]) : "";

  async function add() {
    setErr("");
    if (!finalHex) { setErr(t("bcNeedHex")); return; }
    const c = nums(cmyk);
    const cm = c.length >= 4 ? c.slice(0, 4).map((x) => Math.round(x)).join(", ") : null;
    const { data, error } = await sb.from("brand_colors").insert({ company_id: companyId, name: name.trim(), hex: finalHex, cmyk: cm, position: colors.length }).select("id, name, hex, cmyk").single();
    if (error || !data) { setErr(t("bcError")); return; }
    onChange([...colors, data as BrandColor]); setName(""); setHex(""); setRgb(""); setCmyk(""); setAdding(false);
  }
  async function remove(id: string) {
    await sb.from("brand_colors").delete().eq("id", id);
    onChange(colors.filter((c) => c.id !== id));
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[#0b1f3a]">{t("bcTitle")}</span>
        {colors.length > 0 && <button type="button" onClick={() => onApply(colors)} className="rounded-[10px] border border-[#14a39a] px-2 py-0.5 text-[12px] font-semibold text-[#0f766e] hover:bg-[#f3fbf8]">{t("bcApply")}</button>}
      </div>
      {colors.length === 0 && !adding && <p className="mb-2 text-[12.5px] text-slate-500">{t("bcEmpty")}</p>}
      <div className="space-y-1.5">
        {colors.map((c) => {
          const n = parseInt(c.hex.slice(1), 16), auto = hexToCmyk(c.hex);
          return (
            <div key={c.id} className="group flex items-center gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-50">
              <span className="h-8 w-8 shrink-0 rounded-lg border border-slate-200" style={{ background: c.hex }} />
              <div className="min-w-0 flex-1 text-[12px] leading-tight text-slate-600">
                <span className="block truncate font-semibold text-[#0b1f3a]">{c.name || c.hex.toUpperCase()}</span>
                <span className="block">{c.hex.toUpperCase()} · RGB {(n >> 16) & 255}, {(n >> 8) & 255}, {n & 255}</span>
                CMYK {c.cmyk ?? `${auto.c}, ${auto.m}, ${auto.y}, ${auto.k}`}
                {c.cmyk && <span className="ml-1 rounded-[8px] border border-[#14a39a] px-1 text-[10px] font-semibold text-[#0f766e]">{t("bcOfficial")}</span>}
              </div>
              <button type="button" onClick={() => remove(c.id)} title={t("delete")} aria-label={t("delete")} className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
              </button>
            </div>
          );
        })}
      </div>
      {adding ? (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
          <div className="grid grid-cols-[auto_1fr] items-center gap-2">
            <span className="h-9 w-9 rounded-lg border border-slate-200" style={{ background: finalHex || "#ffffff" }} />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("bcName")} className={field} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label><span className="mb-0.5 block text-[10.5px] font-semibold uppercase text-slate-500">HEX</span><input value={hex} onChange={(e) => setHex(e.target.value)} placeholder="#1B2E5A" className={`${field} font-mono uppercase`} /></label>
            <label><span className="mb-0.5 block text-[10.5px] font-semibold uppercase text-slate-500">RGB</span><input value={rgb} onChange={(e) => setRgb(e.target.value)} placeholder="27, 46, 90" className={field} /></label>
            <label><span className="mb-0.5 block text-[10.5px] font-semibold uppercase text-slate-500">CMYK</span><input value={cmyk} onChange={(e) => setCmyk(e.target.value)} placeholder="100, 89, 36, 30" className={field} /></label>
          </div>
          <p className="text-[11.5px] text-slate-500">{t("bcHelp")}</p>
          {err && <p className="text-[12px] text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setAdding(false); setErr(""); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] text-slate-600">{t("cancel")}</button>
            <button type="button" onClick={add} className="rounded-lg bg-[#0b1f3a] px-3 py-1.5 text-[13px] font-semibold text-white">{t("bcSave")}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 text-[13px] font-semibold text-[#0f766e] hover:underline">+ {t("bcAdd")}</button>
      )}
    </div>
  );
}

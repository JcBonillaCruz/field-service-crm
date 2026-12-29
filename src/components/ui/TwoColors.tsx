"use client";

import { useTranslations } from "next-intl";
import ColorPicker from "@/components/ui/ColorPicker";

// Paso P.5 · Color principal y color de detalle de un documento (cotización, factura o reporte).
// "" = el color con el que viene la plantilla. Si la plantilla usa un solo color, base.detail llega en null.
export type DocColors = { main: string; detail: string };
const MAIN = ["#071d49", "#1a2744", "#111827", "#1d4e89", "#0369a1", "#0f766e", "#15803d", "#7c2d12", "#be123c", "#5b21b6"];
const DETAIL = ["#f97316", "#e8713a", "#f5b800", "#facc15", "#ef4444", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6", "#94a3b8"];

export default function TwoColors({ value, base, onChange }: { value: DocColors; base: { main: string; detail: string | null }; onChange: (v: DocColors) => void }) {
  const t = useTranslations("tplGallery");
  const row = (k: "main" | "detail", label: string, list: string[]) => {
    const now = value[k] || base[k] || "#000000";
    return (
      <div className="min-w-0">
        <ColorPicker label={label} value={now} onChange={(c) => onChange({ ...value, [k]: c })} />
        <div className="mt-2 flex flex-wrap gap-2">
          {list.map((c) => <button key={c} type="button" onClick={() => onChange({ ...value, [k]: c })} aria-label={`${label} ${c}`} aria-pressed={now.toLowerCase() === c}
            className={`h-6 w-6 rounded-full transition-transform hover:scale-110 ${now.toLowerCase() === c ? "ring-2 ring-[#0b1f3a] ring-offset-2" : ""}`} style={{ background: c }} />)}
        </div>
      </div>
    );
  };
  return (
    <div>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {row("main", t("mainColor"), MAIN)}
        {base.detail !== null && row("detail", t("detailColor"), DETAIL)}
      </div>
      {(value.main || value.detail) && <button type="button" onClick={() => onChange({ main: "", detail: "" })} className="mt-3 text-[13px] font-medium text-[#0f766e] hover:underline">{t("resetColors")}</button>}
    </div>
  );
}

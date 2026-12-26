"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { FormulaMode } from "@/lib/pools";
import FloatModal from "@/components/ui/FloatModal";
import { pBtn, pPri } from "@/components/pools/PoolBits";

export const saveMode = (companyId: string, mode: FormulaMode) =>
  createClient().from("pool_settings").upsert({ company_id: companyId, formula_mode: mode, updated_at: new Date().toISOString() }, { onConflict: "company_id" });

// Paso M.3a · La primera vez: ¿con qué fórmulas quieres trabajar? (solo dueño y gerente). "Después" lo quita hasta la próxima visita.
let later = false;
export default function FormulaChoice({ companyId }: { companyId: string }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(!later);
  const [mode, setMode] = useState<FormulaMode>("mine");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const skip = () => { later = true; setOpen(false); };
  async function go() {
    setBusy(true); setErr(false);
    const { error } = await saveMode(companyId, mode);
    setBusy(false);
    if (error) return setErr(true);
    later = true; setOpen(false);
    if (mode === "mine") router.push("/dashboard/jobs/pools/formulas");
    router.refresh();
  }
  return (
    <FloatModal open={open} onClose={skip} label={t("choiceTitle")} width={560}>
      <div className="px-5 pt-5 sm:px-6"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{t("choiceTitle")}</h2><p className="mt-1 text-[14px] text-slate-600">{t("choiceText")}</p></div>
      <div role="radiogroup" aria-label={t("choiceTitle")} className="grid gap-2.5 overflow-y-auto px-5 py-4 sm:px-6">
        {(["mine", "brightpro", "none"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={`flex gap-3 rounded-[14px] border bg-white px-4 py-3.5 text-left ${mode === m ? "border-[#0b1f3a] ring-1 ring-[#0b1f3a]" : "border-slate-300 hover:border-slate-500"}`}>
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${mode === m ? "border-[#0b1f3a]" : "border-slate-400"}`}>{mode === m && <span className="h-2.5 w-2.5 rounded-full bg-[#0b1f3a]" />}</span>
            <span><b className="block text-[15px] font-bold text-[#0b1f3a]">{t(`mode.${m}`)}</b><span className="text-[14px] text-slate-600">{t(`modeText.${m}`)}</span></span>
          </button>
        ))}
        {err && <p role="alert" className="text-[14px] font-semibold text-[#be123c]">{tc("cantSave")}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4 sm:px-6"><button type="button" onClick={skip} className={pBtn}>{t("later")}</button><button type="button" onClick={go} disabled={busy} className={pPri}>{tc("continue")}</button></div>
    </FloatModal>
  );
}

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";
import type { MoveTo } from "@/lib/financing";

// =====================================================================
// Paso F.1 · Mover a otra compañía: gastos, entradas, gastos fijos o un financiamiento con todos sus pagos.
// La base lo hace en un solo paso (finance_move): o se mueve completo o no se mueve nada. Nada se duplica.
// =====================================================================
export type MoveKind = "expense" | "income" | "recurring" | "financing";

export default function MoveDialog({ kind, ids, what, companies, onClose, onDone }: { kind: MoveKind; ids: string[]; what: string; companies: MoveTo[]; onClose: () => void; onDone: (msg: string) => void }) {
  const t = useTranslations("finMove");
  const [to, setTo] = useState(companies.length === 1 ? companies[0].id : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go() {
    if (!to) return setError(t("pickOne"));
    setBusy(true); setError("");
    const sb = createClient();
    const { data, error: e } = await sb.rpc("finance_move", { p_kind: kind, p_ids: ids, p_to: to });
    if (e || !data) { setBusy(false); return setError((e?.message ?? "").includes("NO_ACCESS") ? t("eAccess") : t("eGeneric")); }
    const r = data as { moved: number; skipped: number; receipts: { id: string; path: string }[] };
    // Las fotos de los recibos viven en la carpeta de cada compañía: se copian a la nueva y luego se borra la vieja
    const table = kind === "income" ? "other_income" : "expenses", box = sb.storage.from("sales-attachments");
    let lost = 0;
    for (const x of r.receipts) {
      const path = `${to}/${x.path.split("/").slice(1).join("/")}`;
      const c = await box.copy(x.path, path);
      if (c.error) { lost++; continue; }
      const u = await sb.from(table).update({ receipt_path: path }).eq("id", x.id);
      if (u.error) { lost++; await box.remove([path]); } else await box.remove([x.path]);
    }
    setBusy(false);
    const name = companies.find((c) => c.id === to)?.name ?? "";
    onDone([r.moved ? t("done", { n: r.moved, name }) : "", r.skipped ? t("skipped", { n: r.skipped }) : "", lost ? t("receipts", { n: lost }) : ""].filter(Boolean).join(" "));
  }
  return (
    <FloatModal open onClose={() => { if (!busy) onClose(); }} label={t("title")} width={440}>
      <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-5">
        <div className="min-w-0"><h2 className="text-[17px] font-semibold text-[#0b1f3a]">{t("title")}</h2><p className="truncate text-[13px] text-slate-500">{what}</p></div>
        <FloatClose onClick={() => { if (!busy) onClose(); }} label={t("cancel")} />
      </div>
      <div className="overflow-y-auto px-5 pb-2 pt-2" role="radiogroup" aria-label={t("title")}>
        {companies.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 py-3 text-[14.5px] text-[#0b1f3a] last:border-b-0">
            <input type="radio" name="bp-move" checked={to === c.id} onChange={() => { setTo(c.id); setError(""); }} className="h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
            <span className={`min-w-0 truncate ${to === c.id ? "font-semibold" : ""}`}>{c.name}</span>
          </label>
        ))}
        <p className="mt-2 text-[12.5px] leading-relaxed text-slate-500">{t(kind === "financing" ? "noteFin" : kind === "recurring" ? "noteRec" : "note")}</p>
        {error && <p role="alert" className="mt-2 text-[13px] text-[#be123c]">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 pb-5 pt-2">
        <button type="button" onClick={onClose} disabled={busy} className={ghostBtn}>{t("cancel")}</button>
        <button type="button" onClick={go} disabled={busy || !to} className={tealBtn}>{busy ? t("moving") : t("move")}</button>
      </div>
    </FloatModal>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

// Paso 6.27 · Quita un anuncio antes de que termine (pide confirmar dentro del mismo botón, sin ventanas del navegador)
export default function EndNotice({ id }: { id: string }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  async function end() {
    setBusy(true);
    const r = await fetch("/api/admin/notice", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    setBusy(false); setAsk(false);
    if (r?.ok) router.refresh();
  }
  return ask ? (
    <span className="flex items-center gap-1.5">
      <button type="button" onClick={end} disabled={busy} className="whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-1.5 text-[12px] font-bold text-white hover:bg-red-700 disabled:opacity-50">{t("x.endNow")}</button>
      <button type="button" onClick={() => setAsk(false)} className="whitespace-nowrap rounded-lg border border-[#e1e5ea] px-2.5 py-1.5 text-[12px] font-semibold">{t("x.cancel")}</button>
    </span>
  ) : (
    <button type="button" onClick={() => setAsk(true)} className="whitespace-nowrap rounded-lg border border-[#e1e5ea] bg-white px-2.5 py-1.5 text-[12px] font-semibold text-[#334155] hover:border-red-200 hover:text-red-600">{t("x.end")}</button>
  );
}

"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

// Paso 10.4 · Aviso pequeño al regresar de Stripe (?billing=ok | founder | card-ok | check | cancel). ?billing=card lleva a Formas de pago.
export default function BillingToast() {
  const t = useTranslations("billing");
  const q = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    const v = q?.get("billing");
    if (!v) return;
    if (v === "card") {
      router.replace("/dashboard/billing/methods");
    } else {
      setMsg(v === "ok" ? { text: t("toastOk"), ok: true } : v === "founder" ? { text: t("toastFounder"), ok: true } : v === "card-ok" ? { text: t("toastCard"), ok: true }
        : v === "cancel" ? { text: t("toastCancel"), ok: false } : { text: t("toastCheck"), ok: false });
      router.replace(path || "/dashboard", { scroll: false });
      if (v === "check") setTimeout(() => router.refresh(), 4000);
    }
  }, [q, path, router, t]);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(id);
  }, [msg]);

  if (!msg) return null;
  return (
    <div role="status" className="fixed bottom-5 right-5 z-[70] max-w-[22rem] rounded-xl border border-[#cfe9e2] bg-white px-4 py-3 text-[14px] text-[#0b1f3a] shadow-[0_14px_40px_rgba(15,40,60,0.16)]" style={{ borderLeft: `3px solid ${msg.ok ? "#14a39a" : "#e8713a"}` }}>
      {msg.text}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import CustomerNoticeSettings from "@/components/jobs/CustomerNoticeSettings";
import { jobError, type JobSettings } from "@/lib/jobs";

// Paso 11.1 · Avisos al cliente dentro de Ajustes generales (guarda en job_settings, igual que Trabajos → Ajustes)
export default function NoticesForm({ companyId, settings }: { companyId: string; settings: JobSettings }) {
  const t = useTranslations("cnSettings");
  const router = useRouter();
  const [s, setS] = useState(settings);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const say = (text: string, error = false) => { setMsg({ text, error }); setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 2500); };

  async function patch(p: Partial<JobSettings>) {
    const before = s;
    setS({ ...s, ...p });
    const { error } = await createClient().from("job_settings").update({ ...p, updated_at: new Date().toISOString() }).eq("company_id", companyId);
    if (error) { setS(before); say(jobError(error), true); } else { say(t("saved")); router.refresh(); }
  }

  return (
    <div className="px-4 py-5 sm:px-7 sm:py-6">
      <div className="max-w-3xl">
        <CustomerNoticeSettings s={s} patch={patch} />
      </div>
      {msg && (
        <p role="status" className={`fixed bottom-6 left-1/2 z-[95] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[14px] font-medium shadow-lg ${msg.error ? "bg-red-600 text-white" : "bg-[#0b1f3a] text-white"}`}>{msg.text}</p>
      )}
    </div>
  );
}

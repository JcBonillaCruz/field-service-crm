"use client";

import { setCurrentCompany } from "@/lib/types";

// Paso 6.25: desde la pantalla de bloqueo, pasar a otra empresa que sí está activa
export default function SwitchCompanyLinks({ companies, label }: { companies: { id: string; name: string }[]; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[14px]">
      <span className="text-slate-500">{label}</span>
      {companies.map((c) => (
        <button key={c.id} type="button" onClick={() => { setCurrentCompany(c.id); window.location.assign("/dashboard"); }}
          className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-[#0f766e] hover:border-[#14a39a] hover:bg-[#e9f7f4]">{c.name}</button>
      ))}
    </div>
  );
}

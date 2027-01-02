"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import LanguagePicker from "@/components/LanguagePicker";
import AdminIcon from "@/components/admin/AdminIcon";
import AdminBell from "@/components/admin/AdminBell";

// Paso 6.27 · Barra de arriba: buscador (lleva a Companies), campanita e idioma
export default function AdminTopBar({ searchLabel }: { searchLabel: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-[#e6e9ed] bg-white/95 pl-16 pr-4 backdrop-blur sm:pr-7 lg:pl-7">
      <form className="flex max-w-[460px] flex-1 items-center gap-2.5 rounded-[10px] border border-[#e4e7eb] bg-[#f3f5f7] px-3.5 py-2 text-[13.5px] text-[#5b6675] focus-within:border-[#0f766e] focus-within:bg-white"
        onSubmit={(e) => { e.preventDefault(); router.push(`/admin/companies${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}>
        <AdminIcon name="search" size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={searchLabel} placeholder={searchLabel} className="min-w-0 flex-1 bg-transparent text-[#0b1f3a] outline-none" />
      </form>
      <div className="ml-auto flex items-center gap-2.5">
        <LanguagePicker compact />
        <AdminBell />
      </div>
    </header>
  );
}

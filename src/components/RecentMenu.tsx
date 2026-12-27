"use client";
import { useOnNavy } from "@/components/header-tone";

import { useTranslations } from "next-intl";
import { useState } from "react";
import Link from "next/link";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";

type Recent = { id: string; name: string };

export function readRecent(): Recent[] {
  try { return JSON.parse(localStorage.getItem("bp-recent-customers") || "[]"); } catch { return []; }
}

export default function RecentMenu() {
  const t = useTranslations("recent");
  const navy = useOnNavy(); // Paso M.0
  const [items, setItems] = useState<Recent[]>([]);
  return (
    <Popover className="relative">
      <PopoverButton aria-label={t("aria")} onClick={() => setItems(readRecent())}
        className={`flex h-10 w-10 items-center justify-center rounded-lg focus:outline-none ${navy ? "text-white/80 hover:bg-white/10 hover:text-white data-[open]:bg-white/15 data-[open]:text-white" : "text-slate-500 hover:bg-white/70 hover:text-[#0b1f3a] data-[open]:bg-white data-[open]:text-[#0b1f3a]"}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 2.6-6.3M3 4v4h4M12 7v5l3 2" /></svg>
      </PopoverButton>
      <PopoverPanel anchor="bottom start" transition
        className="z-50 mt-2 w-72 origin-top rounded-2xl border border-slate-200 bg-white shadow-[0_16px_50px_rgba(15,40,60,0.18)] transition duration-200 ease-out data-[closed]:scale-95 data-[closed]:opacity-0">
        <div className="border-b border-slate-100 px-5 py-3"><p className="font-semibold text-[#0b1f3a]">{t("title")}</p></div>
        {items.length === 0 ? (
          <p className="px-5 py-6 text-center text-sm text-slate-500">{t("empty")}</p>
        ) : (
          <ul className="max-h-80 overflow-y-auto py-1">
            {items.map((r) => (
              <li key={r.id}>
                <Link prefetch={false} href={`/dashboard/customers/${r.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-[#f0faf7]">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></svg>
                  <span className="truncate text-slate-700">{r.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverPanel>
    </Popover>
  );
}

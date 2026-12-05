"use client";

import { useState } from "react";
import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from "@headlessui/react";
import { createClient } from "@/lib/supabase/client";
import { Check, Chevron, optionClass, panelClass } from "@/components/ui/SearchSelect";
import { inputClass } from "@/components/customers/ui";
import { InvCategory } from "@/lib/inventory";
import { useTranslations } from "next-intl";
import { confirmDelete } from "@/lib/confirm";

const NEW = "__new__";

// Categoría: busca o crea una nueva ahí mismo (\"+ Create ...\" siempre visible al escribir)
export default function CategoryPicker({ companyId, value, categories, onChange, onCreated, onDeleted, id }: {
  companyId: string; value: string | null; categories: InvCategory[]; id?: string;
  onChange: (id: string | null) => void; onCreated: (c: InvCategory) => void; onDeleted?: (id: string) => void;
}) {
  const t = useTranslations("invBits");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const q = query.trim();
  const list = categories.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  const exact = categories.some((c) => c.name.toLowerCase() === q.toLowerCase());

  async function pick(v: string | null) {
    setErr("");
    if (v !== NEW) { onChange(v); return; }
    setBusy(true);
    const { data, error } = await createClient().from("item_categories").insert({ company_id: companyId, name: q }).select("id, name").single();
    setBusy(false);
    if (error || !data) return setErr(error?.code === "23505" ? t("catExists") : t("eCat"));
    onCreated(data as InvCategory); onChange((data as InvCategory).id); setQuery("");
  }

  // Borrar una categoría creada por error: los productos que la tenían quedan "sin categoría" (no se borran)
  async function remove(c: InvCategory) {
    setErr("");
    const sb = createClient();
    const { count } = await sb.from("items").select("id", { count: "exact", head: true }).eq("category_id", c.id);
    const n = count ?? 0;
    if (!(await confirmDelete({ title: t("delCatQ", { name: c.name }), message: n ? t("delCatMsg", { n }) : undefined }))) return;
    const { error } = await sb.from("item_categories").delete().eq("id", c.id);
    if (error) return setErr(t("eDelCat"));
    if (value === c.id) onChange(null);
    onDeleted?.(c.id);
  }

  return (
    <div>
      <Combobox immediate value={value} onChange={pick} onClose={() => setQuery("")}>
        <div className="relative">
          <ComboboxInput id={id} autoComplete="off" placeholder={t("catPh")}
            displayValue={(v: string | null) => categories.find((c) => c.id === v)?.name ?? ""}
            onChange={(e) => setQuery(e.target.value)} className={`${inputClass} pr-10`} />
          <ComboboxButton aria-label={t("showCats")} className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400"><Chevron /></ComboboxButton>
        </div>
        <ComboboxOptions anchor="bottom start" transition className={`${panelClass} w-[var(--input-width)]`}>
          {!q && <ComboboxOption value={null} className={optionClass}><span className="text-slate-400">{t("noCat")}</span><Check /></ComboboxOption>}
          {list.map((c) => (
            <ComboboxOption key={c.id} value={c.id} className={`${optionClass} group/cat`}>
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <Check />
              {onDeleted && (
                <button type="button" aria-label={t("delCat")} title={t("delCat")}
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); remove(c); }}
                  className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500 sm:opacity-0 sm:group-hover/cat:opacity-100 sm:group-data-[focus]/cat:opacity-100">
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h12M8 6V4.5h4V6M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6" /></svg>
                </button>
              )}
            </ComboboxOption>
          ))}
          {q && !exact && (
            <ComboboxOption value={NEW} className={`${optionClass} border-t border-slate-100 font-medium text-[#0f766e]`}>
              <span className="flex items-center gap-2">
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>
                {busy ? t("creating") : t("create", { q })}
              </span>
            </ComboboxOption>
          )}
        </ComboboxOptions>
      </Combobox>
      {err && <p className="mt-1 text-[13px] text-red-600">{err}</p>}
    </div>
  );
}

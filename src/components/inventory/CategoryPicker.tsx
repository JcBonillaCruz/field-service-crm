"use client";

import { useState } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { createClient } from "@/lib/supabase/client";
import { Chevron } from "@/components/ui/SearchSelect";
import { InvCategory } from "@/lib/inventory";
import { useTranslations } from "next-intl";
import { confirmDelete } from "@/lib/confirm";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const CheckIcon = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-[#0f766e]" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>
);

// Paso 8.3: Categoría — un botón que abre la lista (sin teclado). El teclado solo sale al tocar "Crear nueva categoría".
// La lista siempre abre hacia abajo; cada categoría tiene su basurero para borrarla si se creó por error.
export default function CategoryPicker({ companyId, value, categories, onChange, onCreated, onDeleted, id }: {
  companyId: string; value: string | null; categories: InvCategory[]; id?: string;
  onChange: (id: string | null) => void; onCreated: (c: InvCategory) => void; onDeleted?: (id: string) => void;
}) {
  const t = useTranslations("invBits");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const current = categories.find((c) => c.id === value) ?? null;
  const q = fold(name);
  const exact = q ? categories.find((c) => fold(c.name) === q) ?? null : null;
  // Parecidas a lo que se escribe (para no crear dos casi iguales)
  const similar = q.length >= 3 ? categories.filter((c) => { const f = fold(c.name); return f.includes(q) || q.includes(f); }).slice(0, 3) : [];

  function reset() { setAdding(false); setName(""); setErr(""); }

  async function create(close: () => void) {
    const n = name.trim();
    if (!n || busy) return;
    if (exact) { onChange(exact.id); reset(); close(); return; }
    setBusy(true); setErr("");
    const { data, error } = await createClient().from("item_categories").insert({ company_id: companyId, name: n }).select("id, name").single();
    setBusy(false);
    if (error || !data) return setErr(error?.code === "23505" ? t("catExists") : t("eCat"));
    onCreated(data as InvCategory); onChange((data as InvCategory).id); reset(); close();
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

  const row = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] transition-colors";

  return (
    <div>
      <Popover className="relative">
        {({ close }) => (
          <>
            <PopoverButton id={id} aria-label={t("showCats")} onClick={reset}
              className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-left text-[15px] transition-colors hover:border-[#14a39a] focus:outline-none data-[open]:border-[#0f766e] data-[open]:bg-white data-[open]:ring-4 data-[open]:ring-[#14a39a]/15">
              <span className={`min-w-0 flex-1 truncate ${current ? "text-[#0b1f3a]" : "text-slate-400"}`}>{current?.name ?? t("catPh")}</span>
              <Chevron />
            </PopoverButton>
            {/* Pegado debajo del botón (sin "anchor"): nunca se voltea hacia arriba */}
            <PopoverPanel transition
              className="absolute left-0 top-full z-[100] mt-1 flex w-full min-w-[16rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_16px_44px_rgba(15,40,60,0.16)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0">
              <div className="max-h-64 overflow-y-auto p-1.5">
                <button type="button" onClick={() => { onChange(null); close(); }} className={`${row} ${!value ? "bg-[#eef8f5]" : "hover:bg-[#f3fbf8]"}`}>
                  <span className="flex-1 text-slate-400">{t("noCat")}</span>{!value && <CheckIcon />}
                </button>
                {categories.map((c) => {
                  const on = c.id === value;
                  return (
                    <div key={c.id} className={`group flex items-center rounded-lg transition-colors ${on ? "bg-[#d7f1eb]" : "hover:bg-[#f3fbf8]"}`}>
                      <button type="button" onClick={() => { onChange(c.id); close(); }} className={`${row} min-w-0 flex-1 hover:bg-transparent`}>
                        <span className={`min-w-0 flex-1 truncate text-[#0b1f3a] ${on ? "font-semibold" : ""}`}>{c.name}</span>
                        {on && <CheckIcon />}
                      </button>
                      {onDeleted && (
                        <button type="button" aria-label={t("delCat")} title={t("delCat")} onClick={() => remove(c)}
                          className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100">
                          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h12M8 6V4.5h4V6M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6" /></svg>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Crear nueva: solo aquí se escribe (y solo aquí sale el teclado) */}
              <div className="border-t border-slate-100 p-2">
                {!adding ? (
                  <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[14.5px] font-medium text-[#0f766e] hover:bg-[#f3fbf8]">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f766e] text-white"><svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M10 5v10M5 10h10" /></svg></span>
                    {t("newCat")}
                  </button>
                ) : (
                  <div className="animate-[bp-fade_0.15s_ease-out]">
                    <div className="flex gap-2">
                      <input autoFocus value={name} maxLength={60} placeholder={t("newCatPh")} autoComplete="off"
                        onChange={(e) => { setName(e.target.value); setErr(""); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); create(close); } if (e.key === "Escape") { e.preventDefault(); reset(); } }}
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[15px] focus:border-[#0f766e] focus:bg-white focus:outline-none" />
                      <button type="button" onClick={() => create(close)} disabled={!name.trim() || busy}
                        className="shrink-0 whitespace-nowrap rounded-lg bg-[#0f766e] px-3.5 text-[14px] font-semibold text-white hover:bg-[#0c5f59] disabled:opacity-40">
                        {busy ? t("creating") : exact ? t("useCat") : t("addCat")}
                      </button>
                    </div>
                    {similar.length > 0 && (
                      <div className="mt-2">
                        <p className="px-0.5 text-[11.5px] text-slate-500">{t("similarCats")}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {similar.map((c) => (
                            <button key={c.id} type="button" onClick={() => { onChange(c.id); reset(); close(); }}
                              className="max-w-full truncate rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] text-[#0b1f3a] hover:border-[#14a39a] hover:bg-[#f3fbf8]">{c.name}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </PopoverPanel>
          </>
        )}
      </Popover>
      {err && <p className="mt-1 text-[13px] text-red-600">{err}</p>}
    </div>
  );
}

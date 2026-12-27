"use client";

import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { useTranslations } from "next-intl";
import { Check, Chevron, optionClass, panelClass } from "@/components/ui/SearchSelect";

// Selector corto sin buscador (etiquetas, tipos, etc.)
export default function SelectMenu({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  placeholder: phIn,
  size,
  cellLabel,
}: {
  id?: string;
  value: string;
  options: { value: string; label: string; divider?: boolean; note?: string }[]; // note: texto chico a la derecha (Paso M.1b)
  onChange: (v: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  cellLabel?: string; // nombre chico arriba (size "cell")
  size?: "sm" | "chip" | "cell" | "time"; // cell: celda de la tarjeta "¿Qué hay que hacer?" · time: hora grande sin borde · sm: compacto (13 px) · chip: botoncito de una línea dentro de una tarjeta (12 px)
}) {
  const tu = useTranslations("ui");
  const placeholder = phIn ?? tu("select");
  const current = options.find((o) => o.value === value);
  return (
    <Listbox value={value} onChange={onChange}>
      {size === "cell" ? (
        <ListboxButton id={id} aria-label={ariaLabel} className="flex min-h-[58px] w-full items-center gap-2.5 text-left outline-none focus-visible:underline">
          <span className="min-w-0 flex-1"><span className="block text-[12.5px] text-slate-600">{cellLabel}</span><span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{current?.label ?? placeholder}</span></span>
          <span className="pointer-events-none shrink-0 text-slate-600"><Chevron /></span>
        </ListboxButton>
      ) : size === "time" ? (
        <ListboxButton id={id} aria-label={ariaLabel} className="h-[54px] w-full truncate rounded-[13px] px-1 text-center text-[17px] font-bold text-[#0b1f3a] outline-none transition-colors hover:text-[#0f766e] focus-visible:ring-2 focus-visible:ring-[#0f766e]">{current?.label ?? placeholder}</ListboxButton>
      ) : size === "chip" ? (
        <ListboxButton id={id} aria-label={ariaLabel}
          className="mt-1 inline-flex h-7 max-w-full items-center gap-1 rounded-[8px] border border-[#cfe7e1] bg-[#f3fbf8] pl-2 pr-1.5 text-[12px] font-semibold text-[#0f766e] transition-colors hover:border-[#14a39a] focus:outline-none data-[open]:border-[#14a39a] data-[open]:bg-white">
          <span className="truncate">{current?.label ?? placeholder}</span>
          <span className="pointer-events-none flex shrink-0 items-center [&_svg]:h-3.5 [&_svg]:w-3.5"><Chevron /></span>
        </ListboxButton>
      ) : (
      <ListboxButton id={id} aria-label={ariaLabel}
        className={`relative w-full rounded-lg border border-slate-200 bg-slate-50 text-left text-slate-800 ${size === "sm" ? "h-9 py-1.5 pl-3 pr-8 text-[13px]" : "py-2.5 pl-4 pr-10 text-[15px]"} focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 data-[open]:border-[#0f766e] data-[open]:bg-white`}>
        <span className={`block truncate ${current ? "" : "text-slate-400"}`}>{current?.label ?? placeholder}</span>
        <span className={`pointer-events-none absolute inset-y-0 right-0 flex items-center text-slate-400 ${size === "sm" ? "px-2" : "px-3"}`}><Chevron /></span>
      </ListboxButton>
      )}
      <ListboxOptions anchor="bottom start" transition className={`${panelClass} ${size === "sm" ? "w-[max(var(--button-width),17rem)]" : size === "chip" ? "w-[max(var(--button-width),12rem)]" : "w-[max(var(--button-width),11rem)]"} focus:outline-none`}>
        {options.map((o) => (
          <ListboxOption key={o.value} value={o.value}
            className={`${optionClass} ${size === "sm" || size === "chip" ? "!text-[13px]" : ""} ${o.divider ? "mt-1 border-t border-slate-100 pt-2.5 text-[#0f766e]" : ""}`}>
            <span className={`truncate ${o.note ? "min-w-0 flex-1" : ""}`}>{o.label}</span>
            {o.note && <span className="ml-3 max-w-[50%] shrink-0 truncate text-[12px] text-slate-500">{o.note}</span>}
            <Check />
          </ListboxOption>
        ))}
      </ListboxOptions>
    </Listbox>
  );
}

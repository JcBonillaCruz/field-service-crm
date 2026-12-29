"use client";

import { useMemo, useState } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { initials, softColor } from "@/lib/types";
import type { CustomerOption } from "@/lib/sales-server";
import { Chevron } from "@/components/ui/SearchSelect";
import { useTranslations } from "next-intl";
import { bringToTop } from "@/lib/bring-to-top";
import { QuickCustomerPop } from "@/components/expenses/PayerPicker";
import Nickname from "@/components/customers/Nickname";
import { ProspectPop } from "@/components/prospects/ProspectForm";
import { LeadOption, leadIdOf } from "@/lib/prospects";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Circulito con las iniciales en color suavecito (como en Customers)
export function Initials({ name, seed, size = 28 }: { name: string; seed: string; size?: number }) {
  const c = softColor(seed);
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full font-semibold" style={{ width: size, height: size, background: c.bg, color: c.text, fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
}

// Selector de cliente: botón con iniciales + panel con buscador arriba y "+ New Customer" abajo (mint, no azul)
// Paso P.2: con `prospects` (solo cotizaciones) se escoge entre Clientes y Prospectos. Un prospecto vale "lead:<id>".
export default function CustomerSelect({ id, value, customers, onChange, companyId, onCreated, prospects, onProspect, business }: { business?: boolean; prospects?: LeadOption[]; onProspect?: (p: LeadOption) => void; companyId: string; onCreated: (c: CustomerOption) => void; id?: string; value: string; customers: CustomerOption[]; onChange: (v: string) => void }) {
  const t = useTranslations("custSelect");
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);
  const [adding, setAdding] = useState<string | null>(null); // Paso G.1: el cliente se crea aquí mismo, sin salir de lo que se está haciendo
  const tp = useTranslations("prospects");
  const [side, setSide] = useState<"c" | "p">(leadIdOf(value) ? "p" : "c");
  const [addLead, setAddLead] = useState<string | null>(null);
  const leads = Boolean(prospects), onP = leads && side === "p";
  const current: CustomerOption | undefined = customers.find((c) => c.id === value) ?? prospects?.find((c) => c.id === value);
  const pool: CustomerOption[] = onP ? prospects! : customers;
  const list = useMemo(() => {
    const q = fold(query.trim());
    return (q ? pool.filter((c) => fold(`${c.display_name} ${c.nickname ?? ""} ${c.company_name ?? ""} ${c.email ?? ""} ${(c as LeadOption).lead?.phone ?? ""} ${(c as LeadOption).lead?.service ?? ""}`).includes(q)) : pool).slice(0, 300);
  }, [pool, query]);
  return (<>
    <Popover className="relative">
      {({ close }) => (
        <>
          <PopoverButton id={id} aria-label={t("customer")} onClick={(e: React.MouseEvent<HTMLButtonElement>) => bringToTop(e.currentTarget)}
            className="group flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 py-2 pl-2.5 pr-3 text-left text-[15px] transition-colors hover:border-[#14a39a] focus:outline-none data-[open]:border-[#0f766e] data-[open]:bg-white data-[open]:ring-4 data-[open]:ring-[#14a39a]/15">
            {current ? <Initials name={current.display_name} seed={current.id} /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-400"><svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="7" r="3" /><path d="M4 17a6 6 0 0 1 12 0" strokeLinecap="round" /></svg></span>}
            <span className={`min-w-0 flex-1 truncate ${current ? "text-[#0b1f3a]" : "text-slate-400"}`}>{current?.display_name ?? (leads ? tp("ph") : t("ph"))}</span>
            {current && leadIdOf(value) && <span className="shrink-0 rounded-full bg-[#fff1e8] px-2 py-0.5 text-[11.5px] font-semibold text-[#b34a17]">{tp("one")}</span>}
            <Chevron />
          </PopoverButton>
          {/* Paso 6.28: el panel va pegado debajo del botón (sin "anchor"), así nunca se voltea hacia arriba */}
          <PopoverPanel transition
            className="absolute left-0 top-full z-[100] mt-1 flex w-full min-w-[18rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_16px_44px_rgba(15,40,60,0.16)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0">
            {leads && (
              <div className="flex gap-1 p-2 pb-0" role="tablist">
                {(["c", "p"] as const).map((k) => (
                  <button key={k} type="button" role="tab" aria-selected={side === k} onClick={() => { setSide(k); setHi(0); }}
                    className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg text-[13.5px] font-semibold transition-colors ${side === k ? "bg-[#0b1f3a] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                    {tp(k === "c" ? "sideC" : "sideP")}<span className={`text-[12px] ${side === k ? "text-white/70" : "text-slate-400"}`}>{k === "c" ? customers.length : prospects!.length}</span></button>
                ))}
              </div>
            )}
            <div className="border-b border-slate-100 p-2">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 focus-within:border-[#0f766e] focus-within:bg-white">
                <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
                <input autoFocus value={query} placeholder={onP ? tp("searchP") : t("search")} autoComplete="off"
                  onChange={(e) => { setQuery(e.target.value); setHi(0); }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); }
                    if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
                    if (e.key === "Enter" && list[hi]) { e.preventDefault(); onChange(list[hi].id); setQuery(""); close(); }
                  }}
                  className="w-full bg-transparent py-2 text-[15px] focus:outline-none" />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto p-1.5">
              {list.length === 0 && <div className="px-3 py-4 text-center text-sm text-slate-500">{onP ? tp("noneP") : t("none")}</div>}
              {list.map((c, i) => {
                const on = c.id === value;
                return (
                  <button key={c.id} type="button" onMouseEnter={() => setHi(i)} onClick={() => { onChange(c.id); setQuery(""); close(); }}
                    className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? "bg-[#d7f1eb]" : i === hi ? "bg-[#eef8f5]" : ""}`}>
                    <Initials name={c.display_name} seed={c.id} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[15px] text-[#0b1f3a] ${on ? "font-semibold" : ""}`}>{c.display_name}</span>
                      <Nickname text={c.nickname} />
                      {(c as LeadOption).lead ? <span className="block truncate text-[12px] text-slate-500">{[(c as LeadOption).lead.phone, (c as LeadOption).lead.service].filter(Boolean).join(" · ") || tp("noContact")}</span> : (c.email || (c.company_name && c.company_name !== c.display_name)) && <span className="block truncate text-[12px] text-slate-500">{[c.company_name !== c.display_name ? c.company_name : null, c.email].filter(Boolean).join(" · ")}</span>}
                    </span>
                    {on && <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-[#0f766e]" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => { if (onP) setAddLead(query.trim()); else setAdding(query.trim()); setQuery(""); close(); }} className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm font-medium text-[#0f766e] hover:bg-[#f3fbf8]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f766e] text-white"><svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M10 5v10M5 10h10" /></svg></span>
              <span className="min-w-0 truncate">{query.trim() ? t("create", { name: query.trim() }) : onP ? tp("newTitle") : t("new")}{onP && query.trim() ? ` · ${tp("one").toLowerCase()}` : ""}</span>
            </button>
          </PopoverPanel>
        </>
      )}
    </Popover>
    {addLead !== null && <ProspectPop companyId={companyId} initial={addLead} onCancel={() => setAddLead(null)} onSaved={(p) => { setAddLead(null); onProspect?.(p); onChange(p.id); }} />}
    {adding !== null && <QuickCustomerPop withSite business={business} companyId={companyId} initial={adding} onCancel={() => setAdding(null)}
      onSaved={(c) => { setAdding(null); onCreated({ id: c.id, display_name: c.display_name, email: c.email ?? null, company_name: c.company_name ?? null, payment_terms: null, currency: null }); onChange(c.id); }} />}
  </>);
}

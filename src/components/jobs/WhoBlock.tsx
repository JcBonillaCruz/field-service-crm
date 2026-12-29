"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import PayerPicker from "@/components/expenses/PayerPicker";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import NewSiteBox, { EMPTY_SITE, type NewSite } from "@/components/jobs/NewSiteBox";
import SelectMenu from "@/components/ui/SelectMenu";
import { addressLine } from "@/lib/jobs";
import { initials } from "@/lib/types";

// ¿Para quién?: buscador grande; al elegir, tarjeta azul con su dirección y teléfono. La dirección se cambia o se agrega aquí mismo.
type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null };
export default function WhoBlock({ title, companyId, customers, customerId, onPick, onCreated, site }: {
  title: string; companyId: string; customers: PayerOption[]; customerId: string | null; onPick: (id: string | null) => void; onCreated: (c: PayerOption) => void;
  site?: { addresses: Addr[]; id: string; onId: (id: string) => void; draft: NewSite | null; onDraft: React.Dispatch<React.SetStateAction<NewSite | null>> };
}) {
  const t = useTranslations("win");
  const tj = useTranslations("jobForm");
  const [typed, setTyped] = useState("");
  const c = customers.find((x) => x.id === customerId);
  if (!c) return (
    <section>
      <h3 className="mb-2 text-[17px] font-bold text-[#0b1f3a]">{title}</h3>
      <PayerPicker big withSite={Boolean(site)} companyId={companyId} people={customers} customerId={null} name={typed} onPick={(x) => onPick(x?.id ?? null)} onType={setTyped} onCreated={onCreated} />
    </section>
  );
  const at = site?.addresses.find((a) => a.id === site.id);
  const sub = [c.nickname, c.company_name !== c.display_name ? c.company_name : null, site && at ? addressLine(at) : null].filter(Boolean).join(" · ");
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-3.5 rounded-2xl bg-[#0b1f3a] px-4 py-3.5 text-white">
        <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[#e8713a] text-[15px] font-bold text-[#0b1f3a]">{initials(c.display_name)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-bold">{c.display_name}</p>
          <p className="flex flex-wrap gap-x-3.5 text-[13px] text-[#cbd6e4]">
            {sub && <span>{sub}</span>}{c.phone && <span>{c.phone}</span>}
            {site && !site.draft && site.addresses.length < 2 && <button type="button" onClick={() => site.onDraft(EMPTY_SITE)} className="font-semibold text-white underline underline-offset-2 hover:no-underline">{site.addresses.length ? t("otherSite") : t("addAddr")}</button>}
          </p>
        </div>
        <button type="button" onClick={() => onPick(null)} className="h-11 shrink-0 rounded-[11px] border border-[#56677f] px-3.5 text-[13.5px] font-semibold transition-colors hover:border-white">{t("change")}</button>
      </div>
      {site && (site.draft ? <NewSiteBox value={site.draft} onChange={site.onDraft} onCancel={() => site.onDraft(null)} />
        : site.addresses.length > 1 && (
          <div className="flex gap-2">
            <div className="min-w-0 flex-1"><SelectMenu value={site.id} ariaLabel={tj("jobSiteLabel")} placeholder={tj("chooseSite")} options={site.addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addressLine(a)}` }))} onChange={site.onId} /></div>
            <button type="button" onClick={() => site.onDraft(EMPTY_SITE)} className="shrink-0 rounded-[11px] bg-[#d3eee6] px-3.5 text-[13.5px] font-bold text-[#0b5a54] transition-colors hover:bg-[#bfe5da]">{t("otherSite")}</button>
          </div>
        ))}
    </section>
  );
}

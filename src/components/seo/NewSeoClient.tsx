"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import type { CustomerOption } from "@/lib/sales-server";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import MoneyInput from "@/components/ui/MoneyInput";
import CustomerSelect from "@/components/sales/CustomerSelect";
import { FIRST_MONTH, SeoMember, SeoPackage } from "@/lib/seo";
import { Dots, TickBox, sLabel, sPri, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";

type Sub = { id: string; customer_id: string; number: string; profile_name: string; total: number };
// =====================================================================
// Paso M.5a · Cliente nuevo de Marketing. El cliente sale de Clientes (o se crea ahí mismo): no se escriben sus datos dos veces.
// Se guarda todo junto en la base (seo_client_add): ficha, mensualidad y primeras tareas.
// =====================================================================
export default function NewSeoClient({ companyId, team, today, boss, me, onClose, onDone }: { companyId: string; team: SeoMember[]; today: string; boss: boolean; me: string; onClose: () => void; onDone: (id: string) => void }) {
  const f = useSeoFmt(today), t = f.t;
  const tc = useTranslations("common");
  const [data, setData] = useState<{ customers: CustomerOption[]; packages: SeoPackage[]; subs: Sub[] } | null>(null);
  const [customer, setCustomer] = useState("");
  const [pkg, setPkg] = useState("");
  const [price, setPrice] = useState(0);
  const [start, setStart] = useState(today);
  const [owner, setOwner] = useState(team.some((m) => m.user_id === me) ? me : team[0]?.user_id ?? "");
  const [sub, setSub] = useState("new");
  const [firstMonth, setFirstMonth] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = createClient();
      const [c, p, s, u] = await Promise.all([
        sb.from("customers").select("id, display_name, nickname, company_name, email, payment_terms, currency").eq("company_id", companyId).order("display_name").limit(5000),
        sb.from("seo_packages").select("id, name, price, tasks").eq("company_id", companyId).order("created_at"),
        sb.from("subscriptions").select("id, customer_id, number, profile_name, total").eq("company_id", companyId).eq("status", "live").limit(3000),
        sb.from("seo_clients").select("customer_id").eq("company_id", companyId).limit(5000),
      ]);
      if (!alive) return;
      if (c.error || p.error) return setErr(t("loadFail"));
      const used = new Set((u.data ?? []).map((x) => x.customer_id as string)), packages = ((p.data ?? []) as Omit<SeoPackage, "clients">[]).map((x) => ({ ...x, price: Number(x.price), clients: 0 }));
      setData({ customers: ((c.data ?? []) as CustomerOption[]).filter((x) => !used.has(x.id)), packages, subs: ((s.data ?? []) as Sub[]).filter((x) => x.customer_id) });
      if (packages.length === 1) { setPkg(packages[0].id); setPrice(packages[0].price); }
    })();
    return () => { alive = false; };
  }, [companyId, t]);
  const mine = data?.subs.filter((s) => s.customer_id === customer) ?? [];
  const pickCustomer = (id: string) => { setCustomer(id); setErr(""); const s = data?.subs.find((x) => x.customer_id === id); setSub(s ? s.id : sub === "none" ? "none" : "new"); };
  const pack = data?.packages.find((p) => p.id === pkg);
  const close = useCallback(async () => {
    if (busy) return;
    if (customer && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), tone: "danger" }))) return;
    onClose();
  }, [busy, customer, onClose, t]);
  async function save() {
    if (!customer) return setErr(t("eClient"));
    if (!pkg) return setErr(t("ePackage"));
    if (!start) return setErr(t("eStart"));
    if (sub === "new" && !(price > 0)) return setErr(t("ePrice"));
    setBusy(true); setErr("");
    const { data: id, error } = await createClient().rpc("seo_client_add", { p_company: companyId, p: { customer_id: customer, package_id: pkg, owner_id: owner || null, start, sub, price,
      first: firstMonth ? FIRST_MONTH.map((x) => ({ title: t(`first.${x.key}`), kind: x.kind, week: x.week })) : [] } });
    if (error || !id) { setBusy(false); return setErr(error?.message.includes("ALREADY") ? t("eAlready") : tc("cantSave")); }
    onDone(id as string);
  }
  return (
    <FloatModal open onClose={close} label={t("newClient")} width={680}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{t("newClient")}</h2><p className={sSub}>{t("newClientSub")}</p></div><FloatClose onClick={close} label={tc("close")} /></div>
      <form id="seo-new" onSubmit={(e) => { e.preventDefault(); save(); }} className="bp-scroll min-h-[min(26rem,60dvh)] flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[#0b1f3a]">
        {!data ? <p className="py-10 text-center text-[14px] text-[#55657a]">{err || tc("loading")}</p> : !data.packages.length ? (
          <div className="py-8 text-center"><p className="text-[15px] font-semibold">{t("needPackage")}</p><p className={`mx-auto mt-1 max-w-sm ${sSub}`}>{boss ? t("needPackageS") : t("askBoss")}</p>{boss && <Link prefetch={false} href="/dashboard/marketing/packages" className={`mt-4 ${sPri}`}>{t("goPackages")}</Link>}</div>
        ) : (<>
          <div><label htmlFor="sn-c" className={sLabel}>{t("client")}</label><CustomerSelect business id="sn-c" value={customer} companyId={companyId} customers={data.customers} onChange={pickCustomer} onCreated={(c) => setData((d) => d && { ...d, customers: [c, ...d.customers] })} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="sn-p" className={sLabel}>{t("package")}</label><SelectMenu id="sn-p" value={pkg} ariaLabel={t("package")} placeholder={t("pickPackage")} options={data.packages.map((p) => ({ value: p.id, label: p.name, note: p.price ? f.money(p.price) : undefined }))} onChange={(id) => { setPkg(id); setPrice(data.packages.find((p) => p.id === id)?.price ?? 0); setErr(""); }} /></div>
            <div><label htmlFor="sn-o" className={sLabel}>{t("ownerQ")}</label><SelectMenu id="sn-o" value={owner} ariaLabel={t("ownerQ")} options={[{ value: "", label: t("nobody") }, ...team.map((m) => ({ value: m.user_id, label: m.full_name }))]} onChange={setOwner} /></div>
            <div><label htmlFor="sn-s" className={sLabel}>{t("startsOn")}</label><DatePicker id="sn-s" value={start} onChange={setStart} /></div>
          </div>
          <div className="border-t border-[#edf1f3] pt-3.5"><p className={sLabel}>{t("monthly")}</p>
            <Dots label={t("monthly")} value={sub} onChange={(v) => { setSub(v); setErr(""); }} options={[...mine.map((s) => ({ value: s.id, label: t("useSub", { no: s.number }), sub: `${s.profile_name} · ${f.money(s.total)}` })), { value: "new", label: t("newSub") }, { value: "none", label: t("noSub") }]} />
            {sub === "new" && <div className="mt-2 flex flex-wrap items-center gap-3"><MoneyInput value={price} ariaLabel={t("monthly")} left wrapClassName="w-[132px]" className="!h-11 !text-[16px] !font-bold" onChange={(n) => { setPrice(n); setErr(""); }} /><span className={`min-w-0 flex-1 ${sSub}`}>{t("newSubHint")}</span></div>}
          </div>
          <div className="border-t border-[#edf1f3] pt-3.5">
            <div className="flex items-center gap-3.5 pl-0.5"><TickBox on={firstMonth} label={t("addFirst")} onClick={() => setFirstMonth(!firstMonth)} /><button type="button" tabIndex={-1} onClick={() => setFirstMonth(!firstMonth)} className="text-left text-[14px] font-semibold">{t("addFirst")}</button></div>
            {firstMonth && <ul className="mt-2">{FIRST_MONTH.map((x) => <li key={x.key} className="flex justify-between gap-3 border-t border-[#edf1f3] py-2 text-[13.5px]"><span>{t(`first.${x.key}`)}</span><span className={`whitespace-nowrap ${sSub}`}>{t("weekN", { n: x.week })}</span></li>)}</ul>}
          </div>
          {pack && <p className={sSub}>{t("bornHint", { n: pack.tasks.length })}</p>}
        </>)}
      </form>
      {data && data.packages.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          {err && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30] sm:w-auto sm:flex-1">{err}</p>}
          <button type="button" onClick={close} disabled={busy} className={`${sSec} max-sm:flex-1`}>{tc("cancel")}</button>
          <button type="submit" form="seo-new" disabled={busy} className={`${sPri} max-sm:flex-[1.5]`}>{busy ? tc("saving") : t("addClient")}</button>
        </div>)}
    </FloatModal>
  );
}

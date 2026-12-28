"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm, confirmDelete } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import SelectMenu from "@/components/ui/SelectMenu";
import MoneyInput from "@/components/ui/MoneyInput";
import { Toast } from "@/components/sales/SalesBits";
import { MarketingArt, OutlineTag } from "@/components/AppIcons";
import { EXAMPLES, FIRST_MONTH, PkgTask, SeoKind, SeoMember, SeoPackage, When, blankPkgTask, newTaskId } from "@/lib/seo";
import { Icon, PAGE, TickBox, kindOptions, sCard, sH2, sInput, sLabel, sLink, sPri, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";

type Draft = { id: string | null; name: string; price: number; tasks: PkgTask[]; clients: number };
// Todas las formas de "cuándo", en una sola lista
const WHENS: [When, number][] = [...[1, 2, 3, 4, 5, 6, 7].map((n) => ["weekday", n] as [When, number]), ...[1, 2, 3, 7].map((n) => ["every", n] as [When, number]), ...[1, 2, 3, 4].map((n) => ["week", n] as [When, number]), ...Array.from({ length: 31 }, (_, i) => ["day", i + 1] as [When, number])];

// Paso M.5a · Paquetes: lo que vende la agencia. Cada paquete crea las tareas del mes. Los cambian el dueño y el gerente.
export default function SeoPackages({ companyId, packages, team, boss, openNew }: { companyId: string; packages: SeoPackage[]; team: SeoMember[]; boss: boolean; openNew: boolean }) {
  const { t, money } = useSeoFmt("");
  const tc = useTranslations("common");
  const router = useRouter();
  const [sel, setSel] = useState(packages[0]?.id ?? "");
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const x = setTimeout(() => setToast(""), 2800); return () => clearTimeout(x); } }, [toast]);
  const blank = (): Draft => ({ id: null, name: "", price: 0, tasks: [blankPkgTask()], clients: 0 });
  useEffect(() => { if (openNew && boss) setEdit(blank()); }, [openNew, boss]);
  useLive(["seo_packages"], () => router.refresh());
  const cur = packages.find((p) => p.id === sel) ?? packages[0];
  const when = (x: Pick<PkgTask, "when" | "n">) => (x.when === "every" && x.n === 1 ? t("when.daily") : t(`when.${x.when}`, { n: x.n, day: x.when === "weekday" ? t(`wd.${x.n}`) : "" }));
  const line = (x: PkgTask) => (x.when !== "every" && x.qty > 1 ? `${x.qty} × ${x.title}` : x.title);
  async function examples() {
    setBusy(true);
    const { error } = await createClient().from("seo_packages").insert(EXAMPLES.map((e) => ({ company_id: companyId, name: t(`ex.${e.key}`), price: 0, tasks: e.tasks.map(([k, kind, qty, w, n, approve]) => ({ id: newTaskId(), title: t(`ex.${k}`), kind, qty, when: w, n, who: null, approve: Boolean(approve) })) })));
    setBusy(false);
    if (error) return setToast(tc("cantSave"));
    setToast(t("exReady")); router.refresh();
  }
  const th = "border-b border-[#e3e9ec] px-5 py-2.5 text-left text-[12.5px] font-semibold text-[#55657a]", td = "border-b border-[#edf1f3] px-5 py-3 text-[13.5px]";
  const nameOf = (id: string | null) => team.find((m) => m.user_id === id)?.full_name ?? t("accountOwner");
  return (
    <div className={PAGE}>
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3"><div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold tracking-tight">{t("packages")}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{t("packagesSub")}</p></div>{boss && <button type="button" onClick={() => setEdit(blank())} className={`${sPri} max-sm:w-full`}><Icon n="plus" />{t("newPackage")}</button>}</header>
      {!packages.length ? (
        <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><MarketingArt size={72} /><h2 className="mt-3 text-[17px] font-bold">{t("pkEmpty")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{boss ? t("pkEmptyS") : t("askBoss")}</p>{boss && <button type="button" disabled={busy} onClick={examples} className={`mt-5 ${sSec}`}>{busy ? tc("saving") : t("useEx")}</button>}</section>
      ) : (<div className="space-y-5">
        <div className="grid items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{packages.map((p) => (
          <section key={p.id} className={`${sCard} relative flex flex-col gap-3.5 p-5 transition-colors ${cur?.id === p.id ? "!border-[#0f766e]" : "hover:!border-[#9fb0ba]"}`}>
            <div><h2 className="text-[17px] font-semibold"><button type="button" aria-pressed={cur?.id === p.id} onClick={() => setSel(p.id)} className="text-left outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:underline">{p.name}</button></h2>
              <p className="mt-0.5 text-[14px]">{p.price > 0 ? <><b className="font-bold">{money(p.price)}</b> {t("perMonth")}</> : <span className="font-semibold text-[#b34a17]">{t("noPrice")}</span>}</p><p className="text-[13px] text-[#55657a]">{t("nWith", { n: p.clients })}</p></div>
            <ul className="flex-1">{p.tasks.map((x) => <li key={x.id} className="flex items-center gap-2.5 border-t border-[#edf1f3] py-2 text-[14px]"><Icon n="check" color="#0f766e" width={2.4} />{line(x)}</li>)}{!p.tasks.length && <li className={sSub}>{t("noTasks")}</li>}</ul>
            {boss && <button type="button" onClick={() => setEdit({ ...p })} className={`relative z-10 w-full ${sSec}`}>{t("editPackage")}</button>}
          </section>))}</div>
        {cur && <section className={`${sCard} overflow-hidden`}><div className="flex items-center justify-between gap-3 px-5 pb-2 pt-[18px]"><h2 className={sH2}>{t("pkTable", { name: cur.name })}</h2>{boss && <button type="button" onClick={() => setEdit({ ...cur, tasks: [...cur.tasks, blankPkgTask()] })} className={sLink}>{t("addTask")}</button>}</div>
          <table className="hidden w-full table-fixed border-separate border-spacing-0 md:table"><thead><tr><th scope="col" className={`${th} w-[32%]`}>{t("autoTask")}</th><th scope="col" className={`${th} w-[12%]`}>{t("qty")}</th><th scope="col" className={`${th} w-[20%]`}>{t("whenCol")}</th><th scope="col" className={`${th} w-[18%]`}>{t("who")}</th><th scope="col" className={th}>{t("approveCol")}</th></tr></thead>
            <tbody>{cur.tasks.map((x) => <tr key={x.id} className="[&:last-child>td]:border-b-0"><td className={`${td} font-semibold`}>{x.title}<span className={`block font-normal ${sSub}`}>{t(`kind.${x.kind}`)}</span></td><td className={td}>{x.when === "every" ? "—" : x.qty}</td><td className={td}>{when(x)}</td><td className={td}>{nameOf(x.who)}</td><td className={td}><OutlineTag tone={x.approve ? "teal" : "gray"}>{x.approve ? tc("yes") : tc("no")}</OutlineTag></td></tr>)}</tbody></table>
          <ul className="md:hidden">{cur.tasks.map((x) => <li key={x.id} className="border-t border-[#edf1f3] px-5 py-3"><p className="text-[14px] font-semibold">{line(x)}</p><p className={sSub}>{when(x)} · {nameOf(x.who)}{x.approve ? ` · ${t("needsYes")}` : ""}</p></li>)}</ul>
        </section>}
      </div>)}
      {edit && <PackageWindow key={edit.id ?? "new"} companyId={companyId} first={edit} team={team} when={when} onClose={() => { setEdit(null); if (openNew) router.replace("/dashboard/marketing/packages"); }} onSaved={(m, id) => { setEdit(null); setToast(m); if (id) setSel(id); if (openNew) router.replace("/dashboard/marketing/packages"); router.refresh(); }} />}
      <Toast text={toast} />
    </div>
  );
}

function PackageWindow({ companyId, first, team, when, onClose, onSaved }: { companyId: string; first: Draft; team: SeoMember[]; when: (x: Pick<PkgTask, "when" | "n">) => string; onClose: () => void; onSaved: (m: string, id?: string) => void }) {
  const { t } = useSeoFmt("");
  const tc = useTranslations("common");
  const [v, setV] = useState(first);
  const [start] = useState(JSON.stringify(first));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const up = (x: Partial<Draft>) => { setV((o) => ({ ...o, ...x })); setErr(""); };
  // El nombre en el otro idioma solo se pide si la tarea es suya: las de ejemplo ya vienen traducidas
  const alt = useLocale() === "es" ? "en" : "es";
  const known = new Set([...EXAMPLES.flatMap((e) => e.tasks.map((x) => t(`ex.${x[0]}`))), ...FIRST_MONTH.map((x) => t(`first.${x.key}`))].map((x) => x.toLowerCase()));
  const task = (id: string, x: Partial<PkgTask>) => up({ tasks: v.tasks.map((y) => (y.id === id ? { ...y, ...x } : y)) });
  const dirty = JSON.stringify(v) !== start;
  const close = useCallback(async () => {
    if (busy) return;
    if (dirty && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), tone: "danger" }))) return;
    onClose();
  }, [busy, dirty, onClose, t]);
  async function save() {
    // Un renglón vacío se ignora
    const tasks = v.tasks.filter((x) => x.title.trim()).map((x) => ({ ...x, title: x.title.trim(), qty: x.when === "every" ? 1 : Math.min(x.when === "weekday" ? 31 : 500, Math.max(1, x.qty)) }));
    if (!v.name.trim()) return setErr(t("ePkName"));
    if (!tasks.length) return setErr(t("ePkTasks"));
    setBusy(true);
    const sb = createClient(), row = { name: v.name.trim(), price: v.price, tasks };
    const { data, error } = v.id ? await sb.from("seo_packages").update(row).eq("id", v.id).select("id").maybeSingle() : await sb.from("seo_packages").insert({ ...row, company_id: companyId }).select("id").single();
    setBusy(false);
    if (error || !data) return setErr(tc("cantSave"));
    onSaved(v.clients ? t("pkSavedNext") : t("saved"), data.id as string);
  }
  async function remove() {
    if (!v.id || !(await confirmDelete({ title: t("delPkQ", { name: first.name }), message: v.clients ? t("delPkMsg", { n: v.clients }) : undefined }))) return;
    setBusy(true);
    const { error } = await createClient().from("seo_packages").delete().eq("id", v.id);
    setBusy(false);
    if (error) return setErr(tc("cantSave"));
    onSaved(t("deleted"));
  }
  return (
    <FloatModal open onClose={close} label={v.id ? t("editPackage") : t("newPackage")} width={1120}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><h2 className="min-w-0 flex-1 text-[18px] font-bold text-[#0b1f3a]">{v.id ? t("editPackage") : t("newPackage")}</h2><FloatClose onClick={close} label={tc("close")} /></div>
      <form id="seo-pk" onSubmit={(e) => { e.preventDefault(); save(); }} className="bp-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4 text-[#0b1f3a]">
        <div className="flex flex-wrap gap-4"><div className="min-w-0 flex-1 basis-60 sm:max-w-sm"><label htmlFor="pk-n" className={sLabel}>{t("pkName")}</label><input id="pk-n" value={v.name} maxLength={80} onChange={(e) => up({ name: e.target.value })} placeholder={t("ex.growth")} className={sInput} autoComplete="off" /></div>
          <div><p className={sLabel}>{t("priceMonth")}</p><MoneyInput value={v.price} ariaLabel={t("priceMonth")} left wrapClassName="w-[140px]" className="!h-11 !text-[16px] !font-bold" onChange={(price) => up({ price })} /></div></div>
        <h3 className="mb-1 mt-5 text-[15px] font-bold">{t("eachMonth")}</h3><p className={`mb-2 ${sSub}`}>{t("eachMonthS")}</p>
        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.25fr)_70px_minmax(0,1.45fr)_minmax(0,1.2fr)_80px_40px] gap-2.5 pb-1 text-[12.5px] font-semibold text-[#55657a] lg:grid"><span>{t("autoTask")}</span><span>{t("area")}</span><span>{t("qty")}</span><span>{t("whenCol")}</span><span>{t("who")}</span><span>{t("approveShort")}</span><span /></div>
        <ul>{v.tasks.map((x, i) => (
          <li key={x.id} className="grid grid-cols-2 items-center gap-2.5 border-t border-[#edf1f3] py-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.25fr)_70px_minmax(0,1.45fr)_minmax(0,1.2fr)_80px_40px] lg:py-2">
            <input value={x.title} maxLength={120} aria-label={`${t("autoTask")} ${i + 1}`} placeholder={t("ex.post")} onChange={(e) => task(x.id, { title: e.target.value })} className={`${sInput} max-lg:col-span-2`} autoComplete="off" />
            <SelectMenu value={x.kind} ariaLabel={t("area")} options={kindOptions(t)} onChange={(k) => task(x.id, { kind: k as SeoKind })} />
            {x.when === "every" ? <span className="text-center text-[14px] text-[#55657a] max-lg:text-left">—</span> : <input inputMode="numeric" value={x.qty || ""} aria-label={t("qty")} onChange={(e) => task(x.id, { qty: Math.min(500, Number(e.target.value.replace(/\D/g, ""))) })} className={`${sInput} !px-2 text-center !font-bold tabular-nums`} />}
            <SelectMenu value={`${x.when}:${x.n}`} ariaLabel={t("whenCol")} options={WHENS.map(([w, n]) => ({ value: `${w}:${n}`, label: when({ when: w, n }) }))} onChange={(s) => { const [w, n] = s.split(":"); task(x.id, { when: w as When, n: Number(n) }); }} />
            <SelectMenu value={x.who ?? ""} ariaLabel={t("who")} options={[{ value: "", label: t("accountOwner") }, ...team.map((m) => ({ value: m.user_id, label: m.full_name }))]} onChange={(s) => task(x.id, { who: s || null })} />
            <span className="flex items-center gap-3 pl-2 lg:justify-center lg:pl-0"><TickBox on={x.approve} label={t("approve")} onClick={() => task(x.id, { approve: !x.approve })} /><span className="text-[13.5px] lg:hidden">{t("approveShort")}</span></span>
            <button type="button" aria-label={`${tc("delete")}: ${x.title}`} onClick={() => up({ tasks: v.tasks.filter((y) => y.id !== x.id) })} className="flex h-10 w-10 items-center justify-center justify-self-end rounded-lg text-slate-500 transition-colors hover:bg-[#fff1f2] hover:text-[#b4123c]"><Icon n="trash" size={18} /></button>
            {x.title.trim() && !known.has(x.title.trim().toLowerCase()) && <input value={x.tr?.[alt] ?? ""} maxLength={120} aria-label={`${t(`tr.${alt}`)}: ${x.title}`} placeholder={t(`tr.${alt}`)} onChange={(e) => task(x.id, { tr: e.target.value ? { [alt]: e.target.value } : undefined })} className={`${sInput} col-span-2 !h-10 !text-[14px] lg:col-span-3`} autoComplete="off" />}
          </li>))}</ul>
        {v.tasks.length < 40 && <button type="button" onClick={() => up({ tasks: [...v.tasks, blankPkgTask()] })} className="mt-1 flex h-11 items-center gap-2 text-[14px] font-semibold text-[#0f766e] hover:text-[#0b1f3a]"><Icon n="plus" />{t("addTask")}</button>}
        {v.clients > 0 && <p className="mt-2 text-[13px] text-[#55657a]">{t("pkNextHint")}</p>}
      </form>
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {err && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
        {v.id && <button type="button" onClick={remove} disabled={busy} aria-label={tc("delete")} className="flex h-10 w-10 items-center justify-center rounded-[11px] text-[#b91c30] transition-colors hover:bg-[#fdeef0]"><Icon n="trash" size={19} /></button>}
        <span className="flex-1 max-sm:hidden" /><button type="button" onClick={close} disabled={busy} className={`${sSec} max-sm:flex-1`}>{tc("cancel")}</button><button type="submit" form="seo-pk" disabled={busy} className={`${sPri} max-sm:flex-[1.5]`}>{busy ? tc("saving") : tc("save")}</button>
      </div>
    </FloatModal>
  );
}

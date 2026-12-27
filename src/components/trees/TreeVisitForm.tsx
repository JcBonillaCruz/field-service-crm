"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { addressLine, fromIsoDay, isoDay } from "@/lib/jobs";
import { DocLang, docLangOf } from "@/lib/doc-lang";
import { compressPhoto, fileId, uploadReason } from "@/lib/photo-compress";
import { useScrollLock } from "@/lib/use-scroll-lock";
import {
  PERMITS, RISKS, Tree, TreePermit, TreePrices, TreeVisit, WOODS, WORKS, Wood, basePrice, blankTree, nearWires, quoteLines, quoteNotes, riskPct, stumpPrice, suggested, treeAmounts, treeName, treePrices, zoneFeet,
} from "@/lib/trees";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import PayerPicker from "@/components/expenses/PayerPicker";
import NewSiteBox, { EMPTY_SITE, NewSite, siteBlank, siteReady } from "@/components/jobs/NewSiteBox";
import PhotoMarkup from "@/components/jobs/PhotoMarkup";
import DatePicker from "@/components/ui/DatePicker";
import MoneyInput from "@/components/ui/MoneyInput";
import SelectMenu from "@/components/ui/SelectMenu";
import { Check, Radio, Stepper, TreeArt, TreeScale, tCard, tH2, tInput, tPri, tSec, tSub } from "@/components/trees/TreeBits";

// =====================================================================
// Paso M.4a · Visita para cotizar árboles. En la computadora es una ventana flotante con todo a la vista;
// en el celular son 3 pantallas: la visita (1) → un árbol (2) → así queda la cotización (3).
// Lo que se va llenando se guarda en el teléfono: si Android cierra la app al abrir la cámara, no se pierde nada.
// =====================================================================
type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null };
type Form = { customer_id: string | null; address_id: string; site: NewSite | null; day: string; min: number; trees: Tree[]; wood: Wood; loads: number; permit: TreePermit; days: number; job_price: number | null; note: string };
type Draft = { id: string; at: string | null; v: Form; fresh: string[] };
const BUCKET = "job-photos";
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const TIMES = Array.from({ length: 96 }, (_, i) => i * 15);
const photosOf = (l: Tree[]) => l.flatMap((t) => [t.photo, t.orig]).filter((x): x is string => Boolean(x));

export default function TreeVisitForm({ companyId, customers: c0, prices: current, own, boss, visit, urls: u0 = {}, presetCustomer }: {
  companyId: string; customers: PayerOption[]; prices: TreePrices; own: boolean; boss: boolean; visit?: TreeVisit; urls?: Record<string, string>; presetCustomer?: string;
}) {
  const t = useTranslations("trees");
  const tc = useTranslations("common");
  const tj = useTranslations("jobForm");
  const ui = useLocale().startsWith("es") ? "es" : "en";
  const jt = useJobsTx();
  const router = useRouter();
  const quoted = Boolean(visit?.quote_id);
  // Ya cotizada: se queda con los precios con los que se cotizó. Si no, usa los de hoy.
  const prices = quoted ? treePrices(visit!.prices) : current;
  const [id, setId] = useState(() => visit?.id ?? crypto.randomUUID());
  const [customers, setCustomers] = useState(c0);
  const [v, setV] = useState<Form>(() => {
    const at = visit ? new Date(visit.visit_at) : new Date();
    return {
      customer_id: visit ? visit.customer_id : c0.some((c) => c.id === presetCustomer) ? presetCustomer! : null, address_id: visit?.address_id ?? "", site: null,
      day: isoDay(at), min: Math.floor((at.getHours() * 60 + at.getMinutes()) / 15) * 15, trees: visit?.trees ?? [], wood: visit?.wood ?? "haul", loads: visit?.loads ?? 1, permit: visit?.permit ?? "ask",
      days: visit?.days ?? 1, job_price: visit?.job_price ?? null, note: visit?.note ?? "",
    };
  });
  const [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState<string | null>(visit?.trees[0]?.id ?? null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [who, setWho] = useState(!v.customer_id); // abierto: escoger cliente, dirección y hora
  const [typed, setTyped] = useState("");
  const [addrs, setAddrs] = useState<Addr[] | null>(null);
  const [lang, setLang] = useState<DocLang | null>(null); // idioma del cliente
  const [urls, setUrls] = useState(u0);
  const [upping, setUpping] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "quote">("");
  const [err, setErr] = useState("");
  const fresh = useRef<string[]>([]); // fotos subidas en esta visita sin guardar todavía
  const file = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  const up = (p: Partial<Form>) => { setV((x) => ({ ...x, ...p })); setDirty(true); setErr(""); };
  const upTree = (tid: string, p: Partial<Tree>) => { setV((x) => ({ ...x, trees: x.trees.map((a) => (a.id === tid ? { ...a, ...p } : a)) })); setDirty(true); setErr(""); };
  const go = (n: 1 | 2 | 3) => { setStep(n); box.current?.scrollTo({ top: 0 }); };

  // ---------- Borrador en el teléfono ----------
  const key = `bp-tree-${companyId}-${visit?.id ?? "new"}`;
  const forget = () => { try { sessionStorage.removeItem(key); } catch { /* sin memoria del navegador */ } };
  useEffect(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(key) ?? "null") as Draft | null;
      if (!d?.v || !Array.isArray(d.v.trees) || d.at !== (visit?.updated_at ?? null)) return;
      setId(d.id); setV(d.v); fresh.current = d.fresh ?? []; setDirty(true); setWho(!d.v.customer_id); setSel(d.v.trees[0]?.id ?? null);
    } catch { /* borrador dañado: se empieza de cero */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (dirty) try { sessionStorage.setItem(key, JSON.stringify({ id, at: visit?.updated_at ?? null, v, fresh: fresh.current } satisfies Draft)); } catch { /* lleno o apagado */ } }, [dirty, v, id, key, visit?.updated_at]);

  // Direcciones e idioma del cliente
  useEffect(() => {
    const cust = v.customer_id;
    if (!cust) { setAddrs(null); setLang(null); return; }
    let alive = true;
    const sb = createClient();
    Promise.all([
      sb.from("customer_addresses").select("id, label, street, unit, city, state, zip").eq("customer_id", cust).order("is_primary", { ascending: false }).order("created_at"),
      sb.from("customers").select("language").eq("id", cust).maybeSingle(),
    ]).then(([a, c]) => {
      if (!alive) return;
      setLang(docLangOf(c.data?.language));
      if (a.error) return;
      const l = (a.data ?? []) as Addr[];
      setAddrs(l);
      setV((x) => (x.customer_id !== cust ? x : { ...x, address_id: l.some((y) => y.id === x.address_id) ? x.address_id : x.site ? "" : l[0]?.id ?? "", site: l.length ? x.site : x.site ?? EMPTY_SITE }));
    });
    return () => { alive = false; };
  }, [v.customer_id]);
  const pickCustomer = (cid: string | null) => { setAddrs(null); setLang(null); up({ customer_id: cid, address_id: "", site: null }); };

  // Enlaces para ver las fotos (las del borrador no vienen con la página)
  const need = photosOf(v.trees).filter((p) => !urls[p]).join("|");
  useEffect(() => {
    if (!need) return;
    let alive = true;
    createClient().storage.from(BUCKET).createSignedUrls(need.split("|"), 3600).then(({ data }) => { if (alive && data) setUrls((u) => ({ ...u, ...Object.fromEntries(data.filter((d) => d.path && d.signedUrl).map((d) => [d.path!, d.signedUrl!])) })); });
    return () => { alive = false; };
  }, [need]);

  const i = v.trees.findIndex((x) => x.id === sel), tree = i >= 0 ? v.trees[i] : null;
  const calc = { trees: v.trees, days: v.days, job_price: v.job_price, wood: v.wood, loads: v.loads };
  const amounts = treeAmounts(prices, calc);
  const quote = quoteLines(prices, calc, lang ?? ui);
  const notes = quoteNotes(v, lang ?? ui);
  const customer = customers.find((c) => c.id === v.customer_id);
  const place = v.site ? [v.site.street, v.site.city].filter((x) => x.trim()).join(", ") : addressLine((addrs?.find((a) => a.id === v.address_id) ?? null) as Parameters<typeof addressLine>[0]);
  const name = customer?.display_name ?? visit?.customer_name ?? "";
  const at = () => { const d = fromIsoDay(v.day); d.setHours(0, v.min, 0, 0); return d; };
  const when = v.day ? `${jt.dayShort(at())}, ${jt.time(at())}` : "";
  const detail = (x: Tree) => (x.work === "stump" ? t("detStump", { d: x.dbh }) : `${t(`work.${x.work}`)} · ${t("detSize", { h: x.height, d: x.dbh })}${x.work === "remove" && x.stump ? ` ${t("plusStump")}` : ""}`);
  const cutting = v.trees.some((x) => x.work !== "stump");

  function addTree() { const x = blankTree(fileId()); up({ trees: [...v.trees, x] }); setSel(x.id); go(2); }
  async function dropTree(x: Tree, n: number) {
    if ((x.photo || x.name.trim() || x.price !== null) && !(await askConfirm({ title: t("dropQ", { name: treeName(x, n, ui) }), confirmLabel: tc("delete"), tone: "danger" }))) return;
    const l = v.trees.filter((y) => y.id !== x.id);
    up({ trees: l }); setSel(l[Math.min(n, l.length - 1)]?.id ?? null); go(1);
  }
  // Las fotos se suben en JPG para que salgan en el PDF de la cotización
  const upload = useCallback(async (tid: string, blob: Blob): Promise<string | null> => {
    setUpping(tid); setErr("");
    try {
      const c = await compressPhoto(blob, { jpeg: true, target: 220 * 1024 }), path = `trees/${companyId}/${id}/${fileId()}.${c.ext}`;
      const { error } = await createClient().storage.from(BUCKET).upload(path, c.blob, { contentType: c.mime, cacheControl: "31536000", upsert: false });
      if (error) { setErr(t("ePhoto", { why: uploadReason(error) })); return null; }
      fresh.current = [...fresh.current, path];
      setUrls((u) => ({ ...u, [path]: URL.createObjectURL(c.blob) }));
      return path;
    } catch (e) { setErr(t("ePhoto", { why: (e as Error).message })); return null; } finally { setUpping(null); }
  }, [companyId, id, t]);
  async function takePhoto(f?: File) { if (!f || !tree) return; const p = await upload(tree.id, f); if (p) upTree(tree.id, { photo: p, orig: null, marks: null }); }
  const base = tree?.orig ?? tree?.photo ?? null; // la foto sin marcas

  async function save(then: "list" | "quote") {
    if (busy || upping) return;
    const bad = (m: string, n: 1 | 2 | 3 = 1) => { setErr(m); if (n === 1) setWho(true); go(n); };
    if (!v.customer_id) return bad(t("eCustomer"));
    if (!v.day) return bad(t("eDay"));
    if (v.site && !siteBlank(v.site) && !siteReady(v.site)) return bad(t("eSite"));
    if (then === "quote") {
      if (!v.trees.length) { setErr(t("eTrees")); return go(1); }
      if (prices.by === "job" && !v.job_price) { setErr(t("eJobPrice")); return go(1); }
    }
    setBusy(then === "quote" ? "quote" : "save"); setErr("");
    const sb = createClient(), l = lang ?? docLangOf((await sb.from("customers").select("language").eq("id", v.customer_id).maybeSingle()).data?.language), q = quoteLines(prices, calc, l);
    const { error } = await sb.rpc("tree_visit_save", { p_company: companyId, p_id: id, p: {
      customer_id: v.customer_id, address_id: v.site ? null : v.address_id || null, new_site: v.site && siteReady(v.site) ? v.site : null, visit_at: at().toISOString(), trees: v.trees, wood: v.wood, loads: v.loads,
      permit: v.permit, days: v.days, job_price: v.job_price, note: v.note, prices, lines: q.lines, total: q.total,
    } });
    if (error) { setBusy(""); return setErr(tc("cantSave")); }
    // Ya guardada: se borran las fotos que se cambiaron o se quitaron
    const keep = new Set(photosOf(v.trees)), gone = Array.from(new Set([...photosOf(visit?.trees ?? []), ...fresh.current])).filter((p) => !keep.has(p));
    if (gone.length) await sb.storage.from(BUCKET).remove(gone);
    forget(); fresh.current = [];
    router.push(then === "quote" ? `/dashboard/quotes/new?trees=${id}` : "/dashboard/jobs/trees"); router.refresh();
  }
  const close = useCallback(async () => {
    if (busy) return;
    if (dirty && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), tone: "danger" }))) return;
    if (fresh.current.length) await createClient().storage.from(BUCKET).remove(fresh.current);
    try { sessionStorage.removeItem(key); } catch { /* */ }
    router.push("/dashboard/jobs/trees");
  }, [busy, dirty, key, router, t]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !marking && !document.querySelector('[data-headlessui-state~="open"]')) close(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [close, marking]);

  const show = (n: 1 | 2 | 3) => (step === n ? "flex" : "hidden");
  const titles = { 1: [t("one"), when], 2: [t("treeOf", { a: i + 1, b: v.trees.length }), tree ? treeName(tree, i, ui) : ""], 3: [t("preview"), t("nTrees", { n: v.trees.length })] } as const;
  const warn = !own && !quoted && <p className="rounded-[15px] border border-[#a34a10] bg-white px-4 py-3 text-[13.5px] text-[#0b1f3a]">{t("example")} {boss && <Link prefetch={false} href={`/dashboard/jobs/settings?sec=trees&back=${encodeURIComponent(visit ? `/dashboard/jobs/trees/${visit.id}` : "/dashboard/jobs/trees/new")}`} className="font-semibold underline">{t("putYours")}</Link>}</p>;
  const mainBtn = quoted
    ? <Link prefetch={false} href={`/dashboard/quotes/${visit!.quote_id}`} className={`${tPri} flex-[2] lg:flex-none`}>{t("seeQuote")}</Link>
    : <button type="button" disabled={Boolean(busy || upping)} onClick={() => save("quote")} className={`${tPri} flex-[2] lg:min-w-[190px] lg:flex-none`}>{busy === "quote" ? tc("saving") : t("makeQuote")}</button>;
  const saveBtn = <button type="button" disabled={Boolean(busy || upping)} onClick={() => save("list")} className={`${tSec} flex-1 lg:min-w-[150px] lg:flex-none`}>{busy === "save" ? tc("saving") : tc("save")}</button>;
  return (
    <div className="fixed inset-0 z-[70] flex justify-center bg-[#0b1f3a]/45 lg:p-5" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label={t("one")} className="flex min-h-0 w-full max-w-[1840px] flex-col overflow-hidden bg-[#edf0f4] text-[14.5px] leading-[1.45] text-[#0b1f3a] shadow-2xl lg:rounded-[18px]">
        <header className="flex h-16 shrink-0 items-center gap-1 border-b border-[#d9e1e9] bg-white pl-1.5 pr-4 lg:hidden">
          <button type="button" aria-label={tc("back")} onClick={() => (step === 1 ? close() : go(1))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
          <div className="min-w-0"><h1 className="truncate text-[17px] font-bold leading-tight">{titles[step][0]}</h1><p className={`truncate ${tSub}`}>{titles[step][1]}</p></div>
        </header>
        <header className="hidden shrink-0 items-center gap-3.5 border-b border-[#d9e1e9] bg-white px-[22px] py-4 lg:flex">
          <div className="min-w-0 flex-1"><h1 className="text-[19px] font-bold">{t("one")}</h1><p className={`truncate ${tSub}`}>{[name, place, when].filter(Boolean).join(" · ")}</p></div>
          <button type="button" onClick={close} aria-label={tc("close")} className="flex h-11 w-11 items-center justify-center rounded-xl transition-colors hover:bg-[#edf0f4]"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </header>
        <div ref={box} className="bp-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 lg:grid lg:grid-cols-[340px_minmax(0,1fr)_270px] xl:grid-cols-[420px_minmax(0,1fr)_320px] min-[1700px]:grid-cols-[480px_minmax(0,1fr)_380px] lg:items-start lg:gap-4 lg:px-[22px] lg:py-[18px]">

          {/* 1 · La visita */}
          <div className={`${show(1)} min-w-0 flex-col gap-3 lg:flex`}>
            {warn}
            <section className={`${tCard} px-4 py-3.5`}>
              {who ? (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                  <PayerPicker withSite siteRequired companyId={companyId} people={customers} customerId={v.customer_id} name={typed} hint=" " onPick={(c) => pickCustomer(c?.id ?? null)} onType={setTyped} onCreated={(c) => { setCustomers((l) => [c, ...l]); pickCustomer(c.id); }} />
                  {v.customer_id && (v.site
                    ? <NewSiteBox narrow value={v.site} onChange={(fn) => up({ site: fn(v.site) })} onCancel={() => up({ site: null, address_id: addrs?.[0]?.id ?? "" })} />
                    : addrs?.length ? <div><SelectMenu value={v.address_id} ariaLabel={t("address")} placeholder={t("address")} options={addrs.map((a) => ({ value: a.id, label: addressLine(a as Parameters<typeof addressLine>[0]) }))} onChange={(x) => up({ address_id: x })} /></div> : null)}
                  {v.customer_id && !v.site && addrs && <button type="button" onClick={() => up({ site: EMPTY_SITE, address_id: "" })} className="h-10 justify-self-start text-[14px] font-semibold underline">{t("newAddress")}</button>}
                  <div className="grid grid-cols-[1.25fr_1fr] gap-2"><DatePicker value={v.day} onChange={(day) => up({ day })} /><SelectMenu value={String(v.min)} ariaLabel={tj("startTime")} options={TIMES.map((m) => ({ value: String(m), label: jt.time(new Date(2000, 0, 1, 0, m)) }))} onChange={(x) => up({ min: Number(x) })} /></div>
                  {v.customer_id && <button type="button" onClick={() => setWho(false)} className={`${tSec} !h-11`}>{tc("done")}</button>}
                </div>
              ) : (
                <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="block text-[16px] font-bold">{name}</b>{place && <p className={tSub}>{place}</p>}<p className={tSub}>{when}</p></div>
                  <button type="button" onClick={() => setWho(true)} className="-mr-2 -mt-1.5 h-11 shrink-0 px-2 text-[13.5px] font-semibold underline">{t("change")}</button></div>
              )}
            </section>
            <section className={`${tCard} overflow-hidden`}>
              {v.trees.map((x, n) => (
                <button key={x.id} type="button" onClick={() => { setSel(x.id); go(2); }} aria-current={x.id === sel} className={`flex min-h-[76px] w-full items-center gap-3 border-b border-[#e8edf2] px-3.5 py-2.5 text-left ${x.id === sel ? "lg:bg-[#eef6ff]" : "hover:bg-[#f4f7fa]"}`}>
                  {x.photo && urls[x.photo] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={urls[x.photo]} alt="" className="h-[42px] w-[42px] shrink-0 rounded-full object-cover" /> : <TreeArt />}
                  <span className="min-w-0 flex-1"><b className="block font-semibold">{treeName(x, n, ui)}</b><span className={`block ${tSub}`}>{detail(x)}</span>{nearWires(x) && <span className="block text-[12.5px] font-semibold text-[#b4123c]">{t("wiresShort")}</span>}</span>
                  {prices.by !== "job" && <b className="font-bold tabular-nums">{money(amounts[n] + (x.work === "remove" && x.stump ? stumpPrice(prices, x.dbh) : 0))}</b>}
                </button>
              ))}
              <button type="button" onClick={addTree} className="flex h-[52px] w-full items-center justify-center text-[14.5px] font-semibold hover:bg-[#f4f7fa]">+ {t("addTree")}</button>
            </section>
            {prices.by === "day" && cutting && <section className={`${tCard} py-1 pl-4 pr-3`}><Stepper id="tr-days" label={t("howDays")} sub={t("daysSub", { a: money(prices.day), b: money(prices.half) })} value={v.days} by={0.5} max={365} less={t("less")} more={t("plus")} onChange={(days) => up({ days })} /></section>}
            {prices.by === "job" && <section className={`${tCard} flex items-center gap-3 px-4 py-3.5`}><span className="min-w-0 flex-1 font-semibold">{t("jobPrice")}</span><MoneyInput value={v.job_price ?? 0} ariaLabel={t("jobPrice")} left wrapClassName="w-[130px]" className="!h-[46px] !rounded-[11px] !text-[17px] !font-extrabold" onChange={(n) => up({ job_price: n || null })} /></section>}
            <section className={`${tCard} px-4 pb-2 pt-3.5`}><h2 className={tH2}>{t("woodQ")}</h2>
              <Radio label={t("woodQ")} value={v.wood} options={WOODS.map((x) => ({ value: x, label: t(`wood.${x}`) }))} onChange={(wood) => up({ wood })} />
              {v.wood === "haul" && <div className="border-t border-[#e8edf2] pt-1"><Stepper id="tr-loads" label={t("loads")} sub={prices.by === "job" ? undefined : t("each", { p: money(prices.load) })} value={v.loads} max={200} less={t("less")} more={t("plus")} onChange={(loads) => up({ loads })} /></div>}</section>
            <section className={`${tCard} px-4 pb-2 pt-3.5`}><h2 className={tH2}>{t("permitQ")}</h2><Radio label={t("permitQ")} value={v.permit} options={PERMITS.map((x) => ({ value: x, label: t(`permit.${x}`) }))} onChange={(permit) => up({ permit })} /></section>
          </div>

          {/* 2 · Un árbol */}
          <div className={`${show(2)} min-w-0 flex-col gap-3 ${tree ? "lg:grid lg:grid-cols-2 lg:items-start" : "lg:block"}`}>
            {!tree ? (
              <section className={`${tCard} flex flex-col items-center px-6 py-16 text-center`}><TreeArt size={64} /><h2 className="mt-3 text-[17px] font-bold">{t("noTrees")}</h2><p className="mt-1 max-w-sm text-[14px] text-[#4b5b70]">{t("noTreesSub")}</p><button type="button" onClick={addTree} className={`${tPri} mt-4`}>{t("addTree")}</button></section>
            ) : (<>
              <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
                <button type="button" onClick={() => file.current?.click()} disabled={upping !== null} aria-label={tree.photo ? t("newPhoto") : t("takePhoto")} className="flex h-[190px] w-full items-center justify-center overflow-hidden rounded-[15px] bg-[#dde6e0] text-[13.5px] text-[#3d5145]">
                  {upping === tree.id ? t("uploading") : tree.photo && urls[tree.photo] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={urls[tree.photo]} alt={treeName(tree, i, ui)} className="h-full w-full object-contain" /> : t("treePhoto")}</button>
                <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { takePhoto(e.target.files?.[0]); e.target.value = ""; }} />
                <div className="flex gap-2.5"><button type="button" disabled={upping !== null} onClick={() => file.current?.click()} className={`${tSec} !h-[46px] flex-1 !px-2`}>{tree.photo ? t("newPhoto") : t("takePhoto")}</button><button type="button" disabled={upping !== null || !base || !urls[base]} onClick={() => setMarking(true)} className={`${tSec} !h-[46px] flex-1 !px-2`}>{t("markPhoto")}</button></div>
                <section className={`${tCard} px-4 py-3.5`}><label htmlFor="tr-name" className={`mb-2 block ${tH2}`}>{t("which")}</label><input id="tr-name" value={tree.name} maxLength={80} autoComplete="off" placeholder={t("whichPh")} onChange={(e) => upTree(tree.id, { name: e.target.value })} className={tInput} />
                  <h2 className={`mt-3.5 ${tH2}`}>{t("workQ")}</h2><Radio row label={t("workQ")} value={tree.work} options={WORKS.map((x) => ({ value: x, label: t(`work.${x}`) }))} onChange={(work) => upTree(tree.id, { work })} /></section>
                {tree.work !== "stump" && <section className={`${tCard} order-1 px-4 pb-1.5 pt-3.5 lg:order-none`}><h2 className={tH2}>{t("risks")}</h2>
                  {RISKS.map((r) => <Check key={r} label={t(`risk.${r}`)} on={tree.risks.includes(r)} right={prices.by === "tree" ? <span className={`font-medium ${tSub}`}>+{prices.risk[r]}%</span> : undefined} onChange={() => upTree(tree.id, { risks: tree.risks.includes(r) ? tree.risks.filter((x) => x !== r) : [...tree.risks, r] })} />)}</section>}
              </div>
              <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
                <section className={`${tCard} py-1.5 pl-4 pr-3 ${tree.work === "stump" ? "" : "pb-3.5"}`}>
                  {tree.work !== "stump" && <Stepper id="tr-h" label={t("height")} sub={t("feet")} value={tree.height} by={5} min={5} max={400} less={t("less")} more={t("plus")} onChange={(height) => upTree(tree.id, { height })} />}
                  <div className={tree.work === "stump" ? "" : "border-t border-[#e8edf2]"}><Stepper id="tr-d" label={tree.work === "stump" ? t("stumpSize") : t("trunk")} sub={tree.work === "stump" ? t("inches") : t("trunkSub")} value={tree.dbh} by={2} min={2} max={400} less={t("less")} more={t("plus")} onChange={(dbh) => upTree(tree.id, { dbh })} /></div>
                  {tree.work !== "stump" && <><TreeScale height={tree.height} label={t("nFeet", { n: tree.height })} house={t("house18")} aria={t("scale")} /><p className={`mt-2 ${tSub}`}><b className="font-bold text-[#0b1f3a]">{t("zone", { n: zoneFeet(tree) })}</b> {t("zoneSub")}</p></>}
                </section>
                {nearWires(tree) && <section role="note" className="order-2 flex gap-2.5 rounded-[15px] border-[1.5px] border-[#d3183f] bg-white px-4 py-3 lg:order-none"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" stroke="#b4123c" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" /></svg><p className="text-[13.5px]"><b className="font-bold">{t("noCut")}</b> {t("noCutSub")}</p></section>}
                {prices.by !== "job" && <section className={`${tCard} order-3 px-4 py-3.5 lg:order-none`}><h2 className={`mb-1.5 ${tH2}`}>{t("price")}</h2>
                  {prices.by === "day" && tree.work !== "stump" ? <div className="flex items-baseline justify-between gap-3 text-[13.5px] text-[#4b5b70]"><span>{t("dayShare")}</span><b className="text-[18px] font-extrabold text-[#0b1f3a]">{money(amounts[i])}</b></div> : <>
                    <div className="flex justify-between gap-2.5 py-1 text-[13.5px] text-[#4b5b70]"><span>{tree.work === "stump" ? t("detStump", { d: tree.dbh }) : t(tree.work === "remove" ? "baseRemove" : "baseTrim", { h: tree.height })}</span><span>{money(basePrice(prices, tree))}</span></div>
                    {riskPct(prices, tree) > 0 && <div className="flex justify-between gap-2.5 py-1 text-[13.5px] text-[#4b5b70]"><span>{t("forRisks", { n: riskPct(prices, tree) })}</span><span>+{money(suggested(prices, tree) - basePrice(prices, tree))}</span></div>}
                    <div className="mt-2 flex items-center gap-2.5 border-t border-[#e8edf2] pt-3"><span className="min-w-0 flex-1 font-semibold">{tree.price === null ? t("suggested") : t("yourPrice")}{tree.price !== null && tree.price !== suggested(prices, tree) && <button type="button" onClick={() => upTree(tree.id, { price: null })} className="block min-h-[32px] text-left text-[13px] font-semibold underline">{t("useSuggested", { p: money(suggested(prices, tree)) })}</button>}</span>
                      <MoneyInput key={tree.id} value={tree.price ?? suggested(prices, tree)} ariaLabel={t("price")} placeholder="0" left wrapClassName="w-[124px]" className="!h-[46px] !rounded-[11px] !text-[18px] !font-extrabold" onChange={(n) => upTree(tree.id, { price: n })} /></div></>}
                  {tree.work === "remove" && <div className="mt-2"><Check bold label={t("alsoStump")} on={tree.stump} right={<b className="font-bold">{money(stumpPrice(prices, tree.dbh))}</b>} onChange={() => upTree(tree.id, { stump: !tree.stump })} /></div>}</section>}
                {prices.by === "job" && tree.work === "remove" && <section className={`${tCard} order-3 px-4 py-1.5 lg:order-none`}><Check bold label={t("alsoStump")} on={tree.stump} onChange={() => upTree(tree.id, { stump: !tree.stump })} /></section>}
                <button type="button" onClick={() => dropTree(tree, i)} className="hidden h-11 self-start px-1 text-[14px] font-semibold text-[#b4123c] hover:underline lg:block">{t("dropTree")}</button>
              </div>
            </>)}
          </div>

          {/* 3 · Así queda la cotización */}
          <div className={`${show(3)} min-w-0 flex-col gap-3 lg:flex`}>
            <section className={`${tCard} px-4 py-3 lg:hidden`}><b className="text-[16px] font-bold">{name || t("noCustomer")}</b>{place && <p className={tSub}>{place}</p>}</section>
            {quoted && <p className="rounded-[15px] border border-[#1d4ed8] bg-white px-4 py-3 text-[13.5px]">{t("already")}</p>}
            <section className={`${tCard} px-4 py-1`}>
              {!quote.lines.length && <p className={`py-3 ${tSub}`}>{t("noLines")}</p>}
              {quote.lines.map((l, n) => <div key={n} className="flex gap-3 border-b border-[#e8edf2] py-3"><div className="min-w-0 flex-1"><b className="font-semibold">{l.name}</b><p className={`whitespace-pre-line ${tSub}`}>{l.description}</p></div><b className="font-bold tabular-nums">{money(l.amount)}</b></div>)}
              <div className="flex items-baseline justify-between py-3.5"><b className="font-semibold">{t("total")}</b><b className="text-[20px] font-bold tabular-nums">{money(quote.total)}</b></div>
            </section>
            {lang && lang !== ui && <p className={`px-1 ${tSub}`}>{t(lang === "en" ? "inEnglish" : "inSpanish")}</p>}
            <section className={`${tCard} px-4 py-3.5`}><label htmlFor="tr-note" className={`mb-2 block ${tH2}`}>{t("note")}</label><textarea id="tr-note" value={v.note} maxLength={1500} rows={4} placeholder={t("notePh")} onChange={(e) => up({ note: e.target.value })} className="block w-full resize-none rounded-[11px] border border-[#cbd5df] bg-white px-3.5 py-2.5 text-[16px] text-[#0b1f3a] outline-none placeholder:text-[#5b6b80] focus:border-[#0b1f3a] sm:text-[14px]" />
              {notes !== v.note.trim() && <p className={`mt-2 whitespace-pre-line ${tSub}`}>{t("alsoNote")} {quoteNotes({ ...v, note: null }, lang ?? ui)}</p>}</section>
            <p className={`px-1 ${tSub}`}>{t("opens")}</p>
          </div>
        </div>
        <footer className="shrink-0 border-t border-[#d9e0e8] bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:px-[22px] lg:py-3.5">
          {err && <p role="alert" className="pb-2.5 text-[14px] font-semibold text-[#b4123c]">{err}</p>}
          {step === 1 && <div className="flex items-baseline justify-between pb-2.5 lg:hidden"><span className="font-medium">{t("nTrees", { n: v.trees.length })}</span><b className="text-[20px] font-bold tabular-nums">{money(quote.total)}</b></div>}
          <div className="flex gap-2.5 lg:hidden">
            {step === 1 && <>{saveBtn}<button type="button" disabled={!v.trees.length} onClick={() => go(3)} className={`${tPri} flex-[2]`}>{t("seePreview")}</button></>}
            {step === 2 && tree && <><button type="button" onClick={() => dropTree(tree, i)} className={`${tSec} flex-1`}>{tc("delete")}</button><button type="button" disabled={upping !== null} onClick={() => go(1)} className={`${tPri} flex-[2]`}>{t("treeDone")}</button></>}
            {step === 3 && <>{saveBtn}{mainBtn}</>}
          </div>
          <div className="hidden justify-end gap-2.5 lg:flex">{saveBtn}{mainBtn}</div>
        </footer>
      </div>
      {marking && tree && base && urls[base] && <PhotoMarkup url={urls[base]} initial={tree.marks} busy={upping !== null} onClose={() => setMarking(false)}
        onSave={async (out) => { const p = await upload(tree.id, out.blob); setMarking(false); if (p) upTree(tree.id, { photo: p, orig: base, marks: out.marks }); }} />}
    </div>
  );
}

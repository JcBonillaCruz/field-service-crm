"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm, confirmDelete } from "@/lib/confirm";
import { formatPhone } from "@/lib/types";
import { docLangOf } from "@/lib/doc-lang";
import type { NapKey, SeoClientFull } from "@/lib/seo";
import type { ConnectData } from "@/lib/seo-data";
import dynamic from "next/dynamic";
import AddressLine from "@/components/AddressLine";
import SearchSelect from "@/components/ui/SearchSelect";
import { Dots, Icon, sInput, sLabel, sLink, sSub } from "@/components/seo/SeoBits";
import { Win, useWin } from "@/components/seo/SeoWin";

// =====================================================================
// Paso M.5e2 · Editar todo el cliente desde su ficha: el negocio (datos exactos) y la persona que lo administra. También borrarlo.
// Se guarda todo junto con seo_client_edit: solo viaja lo que cambió.
// =====================================================================
const digits = (s: string) => s.replace(/\D/g, "");
const phone = (s: string) => (/^\+/.test(s.trim()) || digits(s).length > 11 ? s : digits(s).length >= 10 ? formatPhone(s) : s);

// Paso M.5e3 · El mapa de la dirección. Solo busca cuando ya está completa (número, calle y estado o ZIP), no en cada letra
const PinMap = dynamic(() => import("@/components/seo/PinMap"), { ssr: false, loading: () => <div className="h-[190px] animate-pulse rounded-[11px] bg-[#eef3f5]" /> });
const whole = (s: string) => /\d/.test(s) && /,/.test(s) && /(\b[A-Z]{2}\b|\b\d{5}\b)/i.test(s.slice(s.indexOf(",")));
function AddressMap({ line }: { line: string }) {
  const t = useTranslations("seo"), q = line.replace(/\s+/g, " ").trim(), ok = whole(q), [hit, setHit] = useState<{ q: string; at: { lat: number; lng: number } | null } | null>(null), first = useRef(true);
  useEffect(() => {
    if (!ok) return; let on = true;
    const go = setTimeout(async () => { const r = await fetch("/api/seo/point", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ line: q }) }).then((x) => x.json()).catch(() => null); if (on) setHit({ q, at: r?.point ?? null }); }, first.current ? 0 : 700);
    first.current = false; return () => { on = false; clearTimeout(go); };
  }, [q, ok]);
  if (!ok) return null;
  const now = hit?.q === q ? hit : null;
  return <div className="mt-2.5">{now && !now.at ? <p className={sSub}>{t("ed.mapNo")}</p> : hit?.at ? <PinMap lat={hit.at.lat} lng={hit.at.lng} label={q} /> : <div className="h-[190px] animate-pulse rounded-[11px] bg-[#eef3f5]" />}
    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`} target="_blank" rel="noreferrer" className={`inline-flex min-h-[40px] items-center gap-1.5 ${sLink}`}><Icon n="link" size={15} />{t("ed.mapOpen")}</a></div>;
}

export function EditWindow({ d, boss, onDelete, onClose, onSaved }: { d: SeoClientFull; boss: boolean; onDelete: () => void; onClose: () => void; onSaved: (linked: boolean) => Promise<void> }) {
  const t = useTranslations("seo"), tc = useTranslations("common"), cu = d.customer, nap = d.client.nap;
  const was = { name: nap.name ?? cu.name, alias: cu.name, address: nap.address ?? "", phone: nap.phone ?? "", web: nap.web ?? "", hours: nap.hours ?? "", areas: nap.areas ?? "", first: cu.first ?? "", last: cu.last ?? "", tel: cu.number ?? cu.phone ?? "", email: cu.email ?? "" };
  const [v, setV] = useState(was), [lang, setLang] = useState<"es" | "en">(docLangOf(cu.language)), two = was.name.trim() !== was.alias.trim(); // el nombre en Google puede ser distinto al que ve la agencia
  // Su ubicación de Local Falcon: se puede crear primero el cliente y asignársela después
  const [cx, setCx] = useState<ConnectData | null>(null), [lf, setLf] = useState(""), list = cx?.list.lf ?? [], had = cx?.clients.find((x) => x.id === d.client.id)?.lf ?? "", lfWas = had === "none" ? "" : had;
  useEffect(() => { let on = true; createClient().rpc("seo_connect_get", { p_company: d.client.company_id }).then(({ data }) => { if (!on || !data) return; const x = data as ConnectData, mine = x.clients.find((y) => y.id === d.client.id)?.lf ?? ""; setCx(x); setLf(mine === "none" ? "" : mine); }); return () => { on = false; }; }, [d.client.id, d.client.company_id]);
  const ownerOf = (id: string) => cx?.clients.find((x) => x.lf === id && x.id !== d.client.id)?.name;
  function pickLf(id: string) {
    setLf(id); w.setErr(""); const x = list.find((y) => y.id === id); if (!x) return;
    setV((o) => ({ ...o, address: o.address.trim() ? o.address : x.sub ?? "", phone: o.phone.trim() ? o.phone : phone(x.phone ?? ""), web: o.web.trim() ? o.web : x.url ?? "" }));
  }
  const w = useWin(async ({ lf: go, ...p }) => {
    if (Object.keys(p).length) { const e = await saveData(p); if (e) return e; }
    if (go !== undefined) { const { error } = await createClient().rpc("seo_source_save", { p_client: d.client.id, p: { lf: go } }); if (error) { await onSaved(false); return tc("cantSave"); } }
    await onSaved(Boolean(go)); return null;
  }, onClose);
  async function saveData(p: Record<string, unknown>) {
    const { error } = await createClient().rpc("seo_client_edit", { p_client: d.client.id, p });
    if (error) return error.message.includes("BAD_PHONE") ? t("ed.ePhone") : error.message.includes("BAD_EMAIL") ? t("ed.eEmail") : error.message.includes("NO_NAME") ? t("ed.eName") : tc("cantSave");
    return null;
  }
  const set = (k: keyof typeof was) => (e: { target: { value: string } }) => { setV((o) => ({ ...o, [k]: e.target.value })); w.setErr(""); };
  async function submit() {
    const x = Object.fromEntries(Object.entries(v).map(([k, y]) => [k, y.trim()])) as typeof was, dif = (k: keyof typeof was) => x[k] !== was[k].trim();
    if (!x.name || !x.alias) return w.setErr(t("ed.eName"));
    if (x.tel && dif("tel") && digits(x.tel).length < 10) return w.setErr(t("ed.ePhone"));
    if (x.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(x.email)) return w.setErr(t("ed.eEmail"));
    const p: Record<string, unknown> = {}, alias = two ? x.alias : x.name, person: Record<string, string> = {};
    if ((["name", "address", "phone", "web", "hours", "areas"] as const).some(dif)) p.nap = { name: x.name, address: x.address, phone: x.phone, web: x.web, hours: x.hours, areas: x.areas };
    if (alias !== was.alias) p.name = alias;
    if (dif("first")) person.first = x.first; if (dif("last")) person.last = x.last; if (dif("tel")) person.phone = x.tel; if (dif("email")) person.email = x.email;
    if (lang !== docLangOf(cu.language)) person.language = lang === "es" ? "Spanish" : "English";
    if (Object.keys(person).length) p.person = person;
    if (cx && lf !== lfWas) {
      const o = lf && ownerOf(lf); if (o) return w.setErr(t("ed.eTaken", { x: o }));
      if (lfWas && !(await askConfirm({ title: t("ed.lfQ"), message: t("ed.lfMsg"), confirmLabel: t("ed.lfYes"), tone: "danger" }))) return;
      p.lf = lf || null;
    }
    if (!Object.keys(p).length) return onClose();
    w.run(p);
  }
  const box = (k: keyof typeof was, label: string, o: { mode?: "tel" | "url" | "email"; area?: boolean; ph?: string } = {}) => (
    <div className="min-w-0"><label htmlFor={`ed-${k}`} className={sLabel}>{label}</label>{o.area ? <textarea id={`ed-${k}`} rows={2} maxLength={600} value={v[k]} placeholder={o.ph} onChange={set(k)} className={`${sInput} !h-auto resize-y py-2.5`} />
      : <input id={`ed-${k}`} type={o.mode === "tel" ? "tel" : "text"} inputMode={o.mode ?? "text"} autoComplete="off" autoCapitalize={o.mode ? "none" : undefined} maxLength={300} value={v[k]} onChange={set(k)} onBlur={o.mode === "tel" ? () => setV((y) => ({ ...y, [k]: phone(y[k]) })) : undefined} className={sInput} />}</div>);
  const n = (k: NapKey) => t(`nap.${k}`), h = "text-[15px] font-bold text-[#0b1f3a]";
  return (
    <Win title={t("ed.edit")} sub={t("ed.sub")} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")} onSubmit={submit} width={720}
      left={boss ? <button type="button" onClick={onDelete} disabled={w.busy} aria-label={t("ed.del")} className="flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[11px] px-2.5 text-[13.5px] font-semibold text-[#b91c30] transition-colors hover:bg-[#fdeef0]"><Icon n="trash" size={18} /><span className="max-sm:hidden">{t("ed.del")}</span></button> : undefined}>
      <h3 className={h}>{t("ed.biz")}</h3>
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <div className={two ? "" : "sm:col-span-2"}>{box("name", t("ed.name"))}</div>{two && box("alias", t("ed.alias"))}
        <div className="sm:col-span-2"><label htmlFor="ed-address" className={sLabel}>{n("address")}</label><AddressLine id="ed-address" value={v.address} onChange={(x) => { setV((o) => ({ ...o, address: x.slice(0, 300) })); w.setErr(""); }} placeholder={t("ed.addrPh")} className={sInput} /><AddressMap line={v.address} /></div>
        {box("phone", n("phone"), { mode: "tel" })}{box("web", n("web"), { mode: "url" })}
        {box("hours", n("hours"), { area: true, ph: t("nap.hoursPh") })}{box("areas", n("areas"), { area: true, ph: t("nap.areasPh") })}
      </div>
      {cx?.tools.localfalcon && <div><p className={sLabel}>{t("ed.lf")}</p><SearchSelect value={lf} ariaLabel={t("ed.lf")} onChange={pickLf} options={[{ value: "", label: t("ed.lfNone") }, ...(lf && !list.some((x) => x.id === lf) ? [{ value: lf, label: lf }] : []), ...list.map((x) => ({ value: x.id, label: x.name, hint: ownerOf(x.id) ? t("ed.lfTaken", { x: ownerOf(x.id)! }) : undefined, search: `${x.sub ?? ""} ${x.url ?? ""}` }))]} /><p className={`mt-1.5 ${sSub}`}>{t("ed.lfS")}</p></div>}
      <div className="border-t border-[#edf1f3] pt-4"><h3 className={h}>{t("ed.who")}</h3><p className={sSub}>{t("ed.whoS")}</p></div>
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">{box("first", t("ed.first"))}{box("last", t("ed.last"))}{box("tel", t("ed.phone"), { mode: "tel" })}{box("email", t("ed.email"), { mode: "email" })}</div>
      <div><p className={sLabel}>{t("ed.lang")}</p><Dots label={t("ed.lang")} value={lang} options={[{ value: "es", label: t("ed.es") }, { value: "en", label: t("ed.en") }]} onChange={setLang} /></div>
      <Link prefetch={false} href={`/dashboard/customers/${cu.id}/edit`} className={`inline-flex min-h-[40px] items-center gap-1.5 ${sLink}`}>{t("ed.more")}<Icon n="right" size={14} /></Link>
    </Win>
  );
}

export function DeleteWindow({ d, onClose, onGone }: { d: SeoClientFull; onClose: () => void; onGone: () => void }) {
  const t = useTranslations("seo"), tc = useTranslations("common"), name = d.customer.name, [how, setHow] = useState<"seo" | "all">("seo"), money = d.invoices.length > 0 || d.subs.some((s) => s.status === "live" || s.status === "paused");
  const w = useWin(async () => {
    const sb = createClient(), r = how === "seo" ? await sb.rpc("seo_client_remove", { p_id: d.client.id }) : await sb.from("customers").delete().eq("id", d.customer.id).select("id");
    if (r.error || (how === "all" && !(r.data as unknown[] | null)?.length)) return tc("cantSave");
    onGone(); return null;
  }, onClose);
  async function go() {
    const all = how === "all", ok = await confirmDelete({ title: t(all ? "ed.delT" : "delClientQ", { name }), message: all ? [t("ed.delSeoS").split(". ")[0] + ".", t("ed.delAllS"), money ? t("ed.delInv") : ""].filter(Boolean).join(" ") : t("ed.delSeoS"),
      download: { filename: name, data: async () => ({ ficha: d, cliente: (await createClient().from("customers").select("*, customer_addresses(*), customer_phones(*), customer_emails(*)").eq("id", d.customer.id).maybeSingle()).data }) } });
    if (ok) w.run({});
  }
  return (
    <Win title={t("ed.delT", { name })} onClose={onClose} busy={w.busy} err={w.err} save={t("ed.next")} onSubmit={go} width={520}>
      <Dots label={t("ed.del")} value={how} options={[{ value: "seo", label: t("ed.delSeo"), sub: t("ed.delSeoS") }, { value: "all", label: t("ed.delAll"), sub: t("ed.delAllS"), color: "#b91c30" }]} onChange={setHow} />
      {how === "all" && money && <p className="rounded-xl border border-[#b45309] px-3.5 py-3 text-[13.5px]">{t("ed.delInv")}</p>}
    </Win>
  );
}

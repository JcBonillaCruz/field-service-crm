"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { OutlineTag } from "@/components/AppIcons";
import { ConnectClient, ConnectData, Pick3, SRCS, Src } from "@/lib/seo-data";
import SelectMenu from "@/components/ui/SelectMenu";
import { ClientDot, Icon, PAGE, TickBox, useCopy, clientHref, sCard, sH2, sInput, sLabel, sLink, sPri, sSec, sSub, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import { MapWindow, ToolLogo, connected, nameIn, useAutoPull, usePull } from "@/components/seo/ConnectBits";
import UploadWords from "@/components/seo/UploadWords";

type ToolId = "google" | "localfalcon";
export const START = "/api/seo/google/start";
const post = async (b: Record<string, unknown>) => { const r = await fetch("/api/seo/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).catch(() => null); return { ok: Boolean(r?.ok), j: ((await r?.json().catch(() => null)) ?? {}) as { error?: string; n?: number } }; };

// =====================================================================
// Paso M.5c · Marketing → Conexiones. Solo sale lo que ya funciona: Google (Search Console y Analytics), Local Falcon y subir archivo.
// =====================================================================
export default function SeoConnect({ companyId, company, packages, first, google, ok, e }: { companyId: string; company: string; packages: { id: string; name: string }[]; first: ConnectData; google: boolean; ok?: string; e?: string }) {
  const router = useRouter();
  const [d, setD] = useState(first);
  const [manage, setManage] = useState<ToolId | null>(null);
  const [lfOpen, setLfOpen] = useState(false);
  const [mapping, setMapping] = useState<ConnectClient | null>(null);
  const [upload, setUpload] = useState(false);
  const [toast, say] = useSeoToast();
  const f = useSeoFmt(d.today), t = (k: string, v?: Record<string, string | number>) => f.t(`cx.${k}`, v);
  const turn = useRef(0);
  useEffect(() => { setD(first); turn.current++; }, [first]);
  const reload = useCallback(async () => { const me = ++turn.current, { data, error } = await createClient().rpc("seo_connect_get", { p_company: companyId }); if (me === turn.current && !error && data) setD(data as ConnectData); }, [companyId]);
  useLive(["seo_sources", "seo_clients"], () => reload());
  const { busy, pull } = usePull(say, reload);
  useAutoPull(companyId, reload);
  // Al volver de Google: se trae lo que se acaba de encontrar y la dirección queda limpia
  const back = useRef(ok === "google");
  useEffect(() => { if (ok || e) window.history.replaceState(null, "", "/dashboard/marketing/connections"); if (back.current) { back.current = false; pull(); } }, [ok, e, pull]);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(() => { const bad = e && ["boss", "off", "state", "denied", "scopes", "again", "api", "list", "failed"].includes(e); return bad ? { bad: true, text: t(`e.${e}`) } : ok === "google" ? { bad: false, text: t("ok.google") } : null; });

  const copy = useCopy(say), taken = new Set(d.clients.map((c) => c.lf)), fresh = d.tools.localfalcon ? (d.list.lf ?? []).filter((x) => !taken.has(x.id)) : [];
  // La lista grande sale solo la primera vez; después, las que faltan se agregan desde Administrar
  const virgin = !d.clients.some((c) => c.lf && c.lf !== "none");
  const added = (n: number) => { setManage(null); say(t("imDone", { n })); if (n) post({ do: "match" }).then(reload).then(() => pull()); else reload(); };

  const g = d.tools.google, lf = d.tools.localfalcon, any = Boolean(g || lf), using = SRCS.filter((s) => connected(d, s));
  const tagOf = (s: Src) => { const x = s === "lf" ? lf : g; return !x ? <OutlineTag tone="gray">{t("off")}</OutlineTag> : x.status === "error" ? <OutlineTag tone="red">{t("again")}</OutlineTag> : s !== "lf" && !x.parts[s] ? <OutlineTag tone="orange">{t("noPart")}</OutlineTag> : <OutlineTag tone="green">{t("on")}</OutlineTag>; };
  const row = (s: Src) => { const x = s === "lf" ? lf : g, need = !x || x.status === "error" || (s !== "lf" && !x.parts[s]); return (
    <li key={s} className="flex flex-wrap items-center gap-x-3.5 gap-y-3 border-t border-[#edf1f3] py-4">
      <ToolLogo s={s} />
      <div className="min-w-0 flex-1 basis-44"><h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14.5px] font-semibold">{t(s)}{tagOf(s)}</h3><p className="mt-0.5 text-[13.5px]">{t(`${s}S`)}</p><p className={sSub}>{t(s === "lf" ? "lfW" : "free")}</p>{s !== "lf" && <Link prefetch={false} href="/dashboard/marketing/connections/steps" className={`mt-1.5 inline-block ${sLink}`}>{t("steps")}</Link>}</div>
      {d.boss && <span className="max-sm:w-full">{!need ? <button type="button" onClick={() => setManage(s === "lf" ? "localfalcon" : "google")} className={`${sSec} max-sm:w-full`}>{t("manage")}</button>
        : s === "lf" ? <button type="button" onClick={() => setLfOpen(true)} className={`${sPri} max-sm:w-full`}>{t("connect")}</button> : <a href={START} className={`${sPri} max-sm:w-full`}>{t("connect")}</a>}</span>}
    </li>); };
  const cell = (c: ConnectClient, s: Src) => !connected(d, s) ? <span className="text-[#7b8b9a]">{t("noTool")}</span> : !c[s] ? <span className="font-medium text-[#b34a17]">{t("notChosen")}</span> : c[s] === "none" ? <span className="text-[#55657a]">{t("notUsed")}</span> : c.errs[s] ? <span className="text-[#a32020]" title={t(`err.${c.errs[s]}`)}>{nameIn(d.list[s], c[s])}</span> : <>{nameIn(d.list[s], c[s])}</>;
  const missing = (c: ConnectClient) => using.filter((s) => !c[s]).length;
  const state = (c: ConnectClient) => { const n = missing(c), bad = using.some((s) => c.errs[s]), has = using.some((s) => c[s] && c[s] !== "none"); return !any ? <OutlineTag tone="gray">{t("noneYet")}</OutlineTag> : bad ? <OutlineTag tone="red">{t("bad")}</OutlineTag> : n ? <OutlineTag tone="orange">{t("missN", { n })}</OutlineTag> : !has ? <OutlineTag tone="gray">{t("notUsed")}</OutlineTag> : <OutlineTag tone={c.synced_at ? "green" : "gray"}>{t(c.synced_at ? "fresh" : "pending")}</OutlineTag>; };
  const errsOf = (c: ConnectClient) => using.filter((s) => c.errs[s]).map((s) => `${t(s)}: ${t(`err.${c.errs[s]}`)}`).join(" ");
  const see = (c: ConnectClient) => SRCS.some((s) => c[s] && c[s] !== "none") && <Link prefetch={false} href={clientHref(c.id, "data")} className={`inline-flex min-h-[40px] items-center whitespace-nowrap ${sLink}`}>{t("see")}</Link>;
  const act = (c: ConnectClient) => any && <button type="button" onClick={() => setMapping(c)} className={`min-h-[40px] ${sLink}`}>{missing(c) ? t("choose") : f.t("change")}</button>;
  const th = "border-b border-[#e3e9ec] px-5 py-2.5 text-left text-[12.5px] font-semibold text-[#55657a]", td = "border-b border-[#edf1f3] px-5 py-2.5 align-middle text-[13.5px]";
  return (
    <div className={PAGE}>
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold tracking-tight">{t("title")}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{t("sub")}</p></div>
        {any && d.clients.length > 0 && <button type="button" disabled={busy} onClick={() => pull()} className={`${sPri} max-sm:w-full`}><Icon n="down" />{t(busy ? "pulling" : "pull")}</button>}
      </header>
      {note && <p role={note.bad ? "alert" : "status"} className={`mb-5 flex items-start gap-2.5 rounded-xl border bg-white px-4 py-3 text-[13.5px] font-medium ${note.bad ? "border-[#e8713a] text-[#97480c]" : "border-[#059669] text-[#047857]"}`}><Icon n={note.bad ? "bell" : "check"} size={18} /><span className="flex-1">{note.text}</span><button type="button" aria-label={f.t("msg.close")} onClick={() => setNote(null)} className="-my-2 -mr-2 flex h-9 w-9 items-center justify-center"><Icon n="x" /></button></p>}
      {!d.boss && <p className="mb-5 text-[13.5px] text-[#55657a]">{t("askBoss")}</p>}
      <div className={`grid grid-cols-1 items-start gap-5 ${google || g ? "lg:grid-cols-2" : ""}`}>
        {(google || g) && <section className={`${sCard} px-5 pb-1 pt-[18px]`}><h2 className={sH2}>{t("google")}</h2><p className="mb-3.5 mt-0.5 text-[13px] text-[#55657a]">{t("googleS")}</p><ul>{(["gsc", "ga4"] as const).map(row)}</ul></section>}
        <div className={`grid min-w-0 grid-cols-1 gap-5 ${google || g ? "" : "lg:grid-cols-2"}`}>
          <section className={`${sCard} px-5 pb-1 pt-[18px]`}><h2 className={sH2}>{t("tools")}</h2><p className="mb-3.5 mt-0.5 text-[13px] text-[#55657a]">{t("toolsS")}</p><ul>{row("lf")}</ul></section>
          {d.clients.length > 0 && <section className={`${sCard} px-5 py-[18px]`}><h2 className={sH2}>{t("cl")}</h2><p className="mb-3.5 mt-0.5 text-[13px] text-[#55657a]">{t("clS")}</p>
            <div className="flex items-start gap-3.5 border-t border-[#edf1f3] pt-4"><ToolLogo s="ub" /><div className="min-w-0 flex-1"><h3 className="text-[14.5px] font-semibold">{t("ub")}</h3><p className="mt-0.5 text-[13.5px]">{t("ubS")}</p><p className={sSub}>{t("ubW")}</p></div></div>
            <div className="mt-3.5 flex flex-wrap items-center gap-2.5"><a href={`claude://claude.ai/new?q=${encodeURIComponent(t("ubQ", { company }))}`} className={`${sPri} max-sm:w-full`}>{t("ubGo")}</a><button type="button" onClick={() => copy(t("ubQ", { company }))} className={`${sSec} max-sm:w-full`}><Icon n="copy" />{t("ubCopy")}</button>{d.boss && <Link prefetch={false} href="/dashboard/settings/ai" className={sLink}>{t("ubSet")}</Link>}</div></section>}
          {d.clients.length > 0 && <section className={`${sCard} px-5 py-[18px]`}><h2 className={sH2}>{t("other")}</h2><p className="mb-3.5 mt-0.5 text-[13px] text-[#55657a]">{t("otherS")}</p><button type="button" onClick={() => setUpload(true)} className={`${sSec} max-sm:w-full`}><Icon n="up" />{t("upload")}</button></section>}
        </div>
      </div>
      {virgin && fresh.length > 0 && <section className={`${sCard} mt-5 px-5 py-[18px]`}><h2 className={sH2}>{t("imT")}</h2><p className="mb-3 mt-0.5 text-[13px] text-[#55657a]">{t("imS")}</p><ImportAll key={fresh.map((x) => x.id).join()} list={fresh} packages={packages} companyId={companyId} t={t} onDone={added} /></section>}
      <section className={`${sCard} mt-5 overflow-hidden pt-[18px]`}>
        <div className="px-5 pb-3"><h2 className={sH2}>{t("who")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("whoS")}</p></div>
        {!d.clients.length ? <p className="border-t border-[#edf1f3] px-5 py-8 text-center text-[13.5px] text-[#55657a]">{t("noClients")}</p> : <>
          <table className="hidden w-full table-fixed border-separate border-spacing-0 lg:table"><thead><tr><th scope="col" className={`${th} w-[22%]`}>{f.t("client")}</th>{SRCS.map((s) => <th key={s} scope="col" className={th}>{t(s)}</th>)}<th scope="col" className={`${th} w-[17%]`}>{t("dataCol")}</th><th className={`${th} w-[10%]`}><span className="sr-only">{f.t("change")}</span></th></tr></thead>
            <tbody>{d.clients.map((c) => <tr key={c.id} className="[&:last-child>td]:border-b-0"><td className={td}><Link prefetch={false} href={clientHref(c.id, "data")} className="group flex min-w-0 items-center gap-2.5"><ClientDot id={c.id} name={c.name} /><span className="truncate font-semibold group-hover:text-[#0f766e]">{c.name}</span></Link></td>{SRCS.map((s) => <td key={s} className={`break-words ${td}`}>{cell(c, s)}</td>)}<td className={td} title={errsOf(c) || undefined}><div className="flex flex-wrap items-center gap-x-3">{state(c)}{see(c)}</div></td><td className={td}>{act(c)}</td></tr>)}</tbody></table>
          <ul className="lg:hidden">{d.clients.map((c) => <li key={c.id} className="border-t border-[#edf1f3] px-5 py-4"><div className="flex items-center gap-2.5"><ClientDot id={c.id} name={c.name} /><Link prefetch={false} href={clientHref(c.id, "data")} className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">{c.name}</Link>{state(c)}</div>
            <dl className="mt-2.5 space-y-1 text-[13.5px]">{using.map((s) => <div key={s} className="flex gap-3"><dt className="w-[116px] shrink-0 text-[#55657a]">{t(s)}</dt><dd className="min-w-0 break-words">{cell(c, s)}</dd></div>)}</dl>{errsOf(c) && <p className="mt-2 text-[13px] text-[#a32020]">{errsOf(c)}</p>}<div className="flex gap-5">{see(c)}{act(c)}</div></li>)}</ul></>}
      </section>
      {manage && d.tools[manage] && <Manage id={manage} d={d} f={f} say={say} more={manage === "localfalcon" && fresh.length > 0 ? <ImportAll key={fresh.map((x) => x.id).join()} inWin list={fresh} packages={packages} companyId={companyId} t={t} onDone={added} /> : null} onLf={() => { setManage(null); setLfOpen(true); }} onClose={() => setManage(null)} onDone={() => reload()} />}
      {lfOpen && <LocalFalcon t={t} close={f.t("msg.close")} onClose={() => setLfOpen(false)} onDone={(n) => { setLfOpen(false); say(t("lfOk", { n })); reload().then(() => pull()); }} />}
      {mapping && <MapWindow d={d} client={mapping} onClose={() => setMapping(null)} onSaved={(go) => { const id = mapping.id; reload(); if (go) { say(t("savedPull")); pull(id); } else say(f.t("saved")); }} />}
      {upload && <UploadWords clients={d.clients} today={d.today} onClose={() => setUpload(false)} onSaved={(m, id) => { say(m); router.push(clientHref(id, "data")); }} />}
      {toast}
    </div>
  );
}

// Las empresas de su Local Falcon que todavía no son clientes: se agregan todas juntas
function ImportAll({ inWin, list, packages, companyId, t, onDone }: { inWin?: boolean; list: Pick3[]; packages: { id: string; name: string }[]; companyId: string; t: T; onDone: (n: number) => void }) {
  const [on, setOn] = useState<string[]>(() => (inWin ? [] : list.map((x) => x.id))), [pkg, setPkg] = useState(""), [all, setAll] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const flip = (id: string) => setOn((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])), every = on.length === list.length;
  async function add() { if (busy || !on.length) return; setBusy(true); setErr(""); const { data, error } = await createClient().rpc("seo_import", { p_company: companyId, p: { ids: on.slice(0, 200), package_id: pkg || null } }); setBusy(false); if (error) setErr(t("eFail")); else onDone(Number(data) || 0); }
  return (
    <div>
      <div className="flex min-h-[44px] items-center gap-3.5 border-t border-[#edf1f3] pl-0.5"><TickBox on={every} label={t("imAll")} onClick={() => setOn(every ? [] : list.map((x) => x.id))} /><span className="flex-1 text-[14px] font-semibold">{t("imAll")}</span><span className={sSub}>{t("imFew", { n: on.length })}</span></div>
      <ul className={`grid grid-cols-1 gap-x-8 ${inWin ? "" : "md:grid-cols-2"}`}>{(all ? list : list.slice(0, 12)).map((x) => <li key={x.id} className="flex min-h-[54px] items-center gap-3.5 border-t border-[#edf1f3] py-1.5 pl-0.5"><TickBox on={on.includes(x.id)} label={x.name} onClick={() => flip(x.id)} /><button type="button" tabIndex={-1} onClick={() => flip(x.id)} className="min-w-0 flex-1 text-left"><span className="block break-words text-[14px] font-medium">{x.name}</span>{x.sub && <span className={`block truncate ${sSub}`}>{x.sub}</span>}</button></li>)}</ul>
      {!all && list.length > 12 && <button type="button" onClick={() => setAll(true)} className={`min-h-[44px] ${sLink}`}>{t("imMore", { n: list.length })}</button>}
      {err && <p role="alert" className="mt-2 text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-[#edf1f3] pt-4">{packages.length > 0 && <div className="w-full sm:w-[280px]"><p className={sLabel}>{t("imPkg")}</p><SelectMenu value={pkg} ariaLabel={t("imPkg")} options={[{ value: "", label: t("imNone") }, ...packages.map((p) => ({ value: p.id, label: p.name }))]} onChange={setPkg} /></div>}<button type="button" disabled={busy || !on.length} onClick={add} className={`${sPri} !h-11 max-sm:w-full`}><Icon n="plus" />{t("imAdd", { n: on.length })}</button></div>
      {packages.length > 0 && <p className={`mt-1.5 ${sSub}`}>{t("imPkgS")}</p>}
    </div>
  );
}

type T = (k: string, v?: Record<string, string | number>) => string;
const Head = ({ title, sub, close, onClose, s }: { title: string; sub?: string; close: string; onClose: () => void; s: Src }) => <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><ToolLogo s={s} size={34} /><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{title}</h2>{sub && <p className={`break-words ${sSub}`}>{sub}</p>}</div><FloatClose onClick={onClose} label={close} /></div>;
export const Step = ({ n, children }: { n: number; children: React.ReactNode }) => <li className="flex items-start gap-3 text-[14px] leading-relaxed"><span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-[1.6px] border-[#0f766e] text-[12.5px] font-bold text-[#0f766e]">{n}</span><span className="pt-0.5">{children}</span></li>;

function LocalFalcon({ t, close, onClose, onDone }: { t: T; close: string; onClose: () => void; onDone: (n: number) => void }) {
  const [key, setKey] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function save() {
    if (busy) return; setBusy(true); setErr("");
    const r = await post({ do: "localfalcon", key }); setBusy(false);
    if (r.ok) onDone(r.j.n ?? 0); else setErr(t(r.j.error === "BAD_KEY" ? "eKey" : "eFail"));
  }
  return (
    <FloatModal open onClose={onClose} label={t("lfT")} width={540}><Head s="lf" title={t("lfT")} close={close} onClose={onClose} />
      <form onSubmit={(x) => { x.preventDefault(); save(); }} className="bp-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[#0b1f3a]">
        <ol className="space-y-3">{["lf1", "lf2", "lf3"].map((k, i) => <Step key={k} n={i + 1}>{t(k)}</Step>)}</ol>
        <div><label htmlFor="lf-key" className={sLabel}>{t("key")}</label><input id="lf-key" type="password" autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={key} placeholder={t("keyPh")} onChange={(x) => { setKey(x.target.value); setErr(""); }} className={sInput} /></div>
        {err && <p role="alert" className="text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
        <div className="flex flex-wrap gap-2.5"><button type="submit" disabled={busy || !key.trim()} className={`${sPri} max-sm:w-full`}>{t(busy ? "testing" : "test")}</button><a href="https://www.localfalcon.com/" target="_blank" rel="noreferrer noopener" className={`${sSec} max-sm:w-full`}><Icon n="globe" />{t("openLf")}</a></div>
        <p className={sSub}>{t("safe")}</p>
      </form></FloatModal>
  );
}

function Manage({ id, d, f, say, more, onLf, onClose, onDone }: { id: ToolId; d: ConnectData; f: ReturnType<typeof useSeoFmt>; say: (m: string) => void; more: React.ReactNode; onLf: () => void; onClose: () => void; onDone: () => void }) {
  const t: T = (k, v) => f.t(`cx.${k}`, v), x = d.tools[id]!, name = id === "google" ? t("google") : t("lf");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const run = async (b: Record<string, unknown>, ok: string) => { if (busy) return; setBusy(true); setErr(""); const r = await post({ ...b, tool: id }); setBusy(false); onDone(); if (r.ok) { say(ok); onClose(); } else setErr(["NO_ACCESS", "RECONNECT", "API_OFF", "LIMIT"].includes(r.j.error ?? "") ? t(`err.${r.j.error}`) : t("eFail")); };
  const n = (s: Src) => d.list[s]?.length ?? 0;
  return (
    <FloatModal open onClose={onClose} label={name} width={480}><Head s={id === "google" ? "gsc" : "lf"} title={name} sub={x.account ? t("acct", { x: x.account }) : undefined} close={f.t("msg.close")} onClose={onClose} />
      <div className="bp-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[14px] text-[#0b1f3a]">
        <p className="text-[#55657a]">{t("since", { day: f.stamp(x.at).toLowerCase(), who: x.by ?? "—" })}</p>
        <ul>{(id === "google" ? (["gsc", "ga4"] as const) : (["lf"] as const)).map((s) => { const on = s === "lf" || x.parts[s]; return <li key={s} className="flex min-h-[44px] items-center gap-2.5 border-t border-[#edf1f3]"><Icon n={on ? "check" : "x"} size={18} color={on ? "#17803d" : "#a32020"} width={2.2} /><span className="flex-1">{t(s)}</span><span className={sSub}>{on ? n(s) : t("noPart")}</span></li>; })}</ul>
        {more && <div><h3 className="mb-2 text-[14.5px] font-semibold">{t("imMoreT")}</h3>{more}</div>}
        {err && <p role="alert" className="font-medium text-[#b91c30]">{err}</p>}
        <div className={`grid gap-2.5 ${more ? "border-t border-[#edf1f3] pt-4" : ""}`}><button type="button" disabled={busy} onClick={() => run({ do: "reload" }, t("reloaded"))} className={sSec}><Icon n="refresh" />{t("reload")}</button>
          {id === "google" ? <a href={START} className={sSec}><Icon n="link" />{t("reconnect")}</a> : <button type="button" onClick={onLf} className={sSec}><Icon n="key" />{t("reconnect")}</button>}
          <button type="button" disabled={busy} onClick={async () => { if (await confirmDelete({ title: t("removeQ", { x: name }), message: t("removeMsg") })) run({ do: "remove" }, t("removed")); }} className={`${sSec} !text-[#b91c30]`}><Icon n="trash" />{t("remove")}</button></div>
      </div></FloatModal>
  );
}

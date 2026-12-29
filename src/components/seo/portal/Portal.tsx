"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Icon, IconName } from "@/components/seo/icons";
import { Files } from "@/components/seo/Files";
import { useSwipe } from "@/components/ui/useSwipe";
import { OutlineTag } from "@/components/AppIcons";
import { Lang, PortalBrand, PortalView, QuizQ, Ready, SeoFile, accessHow, answered, isImg, prepare } from "@/lib/seo-portal";
import type { AccessKey } from "@/lib/seo";
import { Tx, portalText } from "@/components/seo/portal/text";
import { BizCard, Latest, NowCard, PlanCard, PlanTab, ReportsCard } from "@/components/seo/portal/Progress";

// =====================================================================
// Paso M.5b · Lo que ve el cliente de la agencia: en qué se trabaja ahora, cuánto va su plan, qué se necesita de él,
// aprobar o pedir un cambio, mensajes con fotos y el cuestionario (también con la voz).
// Pregunta si hay algo nuevo con public_seo_ping (directo a la base, un número): no despierta al servidor.
// =====================================================================
const card = "rounded-2xl border border-[#e3e9ec] bg-white p-4 sm:p-6";
const h2 = "text-[17px] font-semibold leading-snug";
const sub = "text-[12.5px] text-[#55657a]";
const big = "flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[11px] border px-4 text-[15px] font-semibold transition-colors disabled:opacity-60";
const navy = `${big} border-[#0b1f3a] bg-[#0b1f3a] text-white hover:bg-[#152b4d]`;
const line = `${big} border-[#cfd8dd] bg-white text-[#0b1f3a] hover:border-[#0b1f3a]`;
const area = "block w-full rounded-xl border border-[#cfd8dd] bg-white px-3.5 py-3 text-[16px] leading-relaxed outline-none placeholder:text-[#5b6b80] focus:border-[#0b1f3a]";
const TABS = ["home", "plan", "approve", "messages"] as const;
type Tab = (typeof TABS)[number];
type Act = (p: Record<string, unknown>) => Promise<boolean>;
type Up = { list: SeoFile[]; busy: boolean; add: (f: FileList | File[] | Ready | null) => void; drop: (path: string) => void; clear: () => void; set: (l: SeoFile[]) => void };
const never = () => () => {};
const keep = { get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } }, set: (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sin espacio o privado */ } } };

export default function Portal({ token, lang, first, brand, preview, tab: tabIn }: { token: string; lang: Lang; first: PortalView; brand: PortalBrand; preview: boolean; tab?: string }) {
  const L = portalText(lang), tag = lang === "es" ? "es-US" : "en-US";
  const [v, setV] = useState(first);
  const [tab, setTab] = useState<Tab>(TABS.includes(tabIn as Tab) ? (tabIn as Tab) : "home");
  const [quiz, setQuiz] = useState(tabIn === "quiz" && Boolean(first.quiz));
  const [open, setOpen] = useState<string | null>(null);
  const [stage, setStage] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [dead, setDead] = useState(false);
  const here = useSyncExternalStore(never, () => true, () => false); // las horas se escriben con la zona del teléfono, no la del servidor
  const rev = useRef(first.rev);
  const put = useCallback((n: PortalView) => { rev.current = n.rev; setV((o) => ({ ...n, access_email: n.access_email ?? o.access_email })); }, []);

  const call = useCallback(async (p: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
    const r = await fetch("/api/client-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...p }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (r?.ok && j) return j;
    const e = (j as { error?: string } | null)?.error;
    if (e === "NO_LINK") setDead(true);
    if (p.do !== "get" && p.do !== "read") setErr(e === "SLOW_DOWN" ? L.eSlow : e === "ANSWERED" ? L.eAns : e === "NO_LINK" ? L.eOff : L.eNet);
    return null;
  }, [token, L]);
  const act: Act = useCallback(async (p) => {
    if (preview) { setErr(L.preview); return false; }
    setErr("");
    const j = await call(p);
    if (j?.view) put(j.view as PortalView);
    return Boolean(j);
  }, [call, preview, put, L]);

  // ¿Algo nuevo? Un número directo de la base; solo con la pantalla a la vista
  useEffect(() => {
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/public_seo_ping`, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    let busy = false;
    const ask = async () => {
      if (document.visibilityState !== "visible" || busy || dead) return;
      busy = true;
      try {
        const r = await fetch(url, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ p_token: token }) });
        if (r.ok) { const n = await r.json(); if (n === null) setDead(true); else if (Number(n) !== rev.current) { const j = await call({ do: "get" }); if (j?.view) put(j.view as PortalView); } }
      } catch { /* sin conexión */ } finally { busy = false; }
    };
    const t = setInterval(ask, 15000);
    document.addEventListener("visibilitychange", ask);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", ask); };
  }, [token, call, put, dead]);
  // Abrir Mensajes = leídos
  const last = v.messages[v.messages.length - 1]?.id;
  useEffect(() => {
    if (tab !== "messages" || quiz || preview || !v.unread) return;
    call({ do: "read" }).then((j) => { if (j) setV((o) => ({ ...o, unread: 0 })); });
  }, [tab, quiz, last, v.unread, preview, call]);

  const go = (t: Tab, id: string | null = null, s: number | null = null) => { setTab(t); setStage(s); setQuiz(false); setOpen(id); setErr(""); window.scrollTo({ top: 0 }); window.history.replaceState(null, "", `${window.location.pathname}?${new URLSearchParams({ t, ...(preview ? { preview: "1" } : {}), ...(new URLSearchParams(window.location.search).get("lang") ? { lang } : {}) })}`); };
  const startQuiz = () => { setQuiz(true); setErr(""); window.scrollTo({ top: 0 }); };
  const step = (n: number) => { const i = TABS.indexOf(tab) + n; if (TABS[i]) go(TABS[i]); };
  const swipe = useSwipe(() => step(-1), () => step(1));
  const day = (iso: string) => { if (!here) return ""; const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso), n = new Date(), same = (a: Date) => a.toDateString() === d.toDateString(); const y = new Date(n); y.setDate(n.getDate() - 1); return same(n) ? L.now : same(y) ? L.yest : d.toLocaleDateString(tag, { day: "numeric", month: "short" }).replace(".", ""); };
  const waiting = v.approvals.filter((a) => a.status === "waiting");
  const one = v.approvals.find((a) => a.id === open) ?? null;
  const badge = (t: Tab) => (t === "approve" ? waiting.length : t === "messages" ? v.unread : 0);
  const icon: Record<Tab, IconName> = { home: "home", plan: "board", approve: "check", messages: "chat" };
  const title = quiz ? L.quizT : tab === "home" ? L.hi(v.first) : tab === "plan" ? L.planT(v.plan.days) : tab === "approve" ? one?.title ?? L.approve : L.messages;
  const wide = !quiz && (tab === "home" || tab === "plan") ? "max-w-[1120px]" : "max-w-[680px]";
  const toLang = (l: Lang) => `?${new URLSearchParams({ lang: l, t: quiz ? "quiz" : tab, ...(preview ? { preview: "1" } : {}) })}`;
  const Num = ({ n }: { n: number }) => (n > 0 ? <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#b34a17] px-1 text-[11px] font-bold leading-none text-white">{n}</span> : null);

  if (dead) return <main lang={lang} className="flex min-h-dvh items-center justify-center bg-[#f6f8f9] px-6 text-center text-[16px] font-medium text-[#0b1f3a]">{L.eOff}</main>;
  return (
    <main lang={lang} className="flex min-h-dvh flex-col bg-[#f6f8f9] text-[#0b1f3a]">
      {preview && <p className="bg-[#0b1f3a] px-4 py-2 text-center text-[13px] font-medium text-white">{L.preview}</p>}
      <header className="border-b border-[#e3e9ec] bg-white">
        <div className={`mx-auto w-full px-5 pb-3.5 pt-4 ${wide}`}>
          <div className="flex min-h-[32px] items-center justify-between gap-3">
            {brand.logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={brand.logo} alt={brand.company} className="max-h-14 max-w-[200px] object-contain object-left" /> : <span className="text-[13px] font-semibold text-[#55657a]">{brand.company}</span>}
            <nav aria-label={L.langs} className="-mr-2 flex shrink-0">{(["es", "en"] as Lang[]).map((l) => <a key={l} href={toLang(l)} hrefLang={l} lang={l} aria-current={l === lang ? "true" : undefined} onClick={() => { document.cookie = `bp_client_lang=${l}; path=/client; max-age=31536000; samesite=lax`; }} className={`flex min-h-[44px] items-center gap-1.5 px-2 text-[13.5px] ${l === lang ? "font-semibold text-[#0b1f3a]" : "font-medium text-[#55657a] hover:text-[#0b1f3a]"}`}><span aria-hidden="true" className={`flex h-4 w-4 items-center justify-center rounded-full border-[1.6px] ${l === lang ? "border-[#0f766e]" : "border-[#8fa1ac]"}`}>{l === lang && <span className="h-2 w-2 rounded-full bg-[#0f766e]" />}</span>{l === "es" ? "Español" : "English"}</a>)}</nav>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            {(quiz || one) && <button type="button" onClick={() => (quiz ? go("home") : setOpen(null))} aria-label={L.back} className="-ml-3 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-[#eef3f5]"><Icon n="left" size={20} width={2} /></button>}
            <h1 className="min-w-0 break-words text-[22px] font-semibold leading-tight">{title}</h1>
          </div>
          <nav aria-label={L.menu} className="-mb-3.5 mt-3 hidden gap-6 sm:flex">{TABS.map((t) => <button key={t} type="button" onClick={() => go(t)} aria-current={tab === t && !quiz ? "page" : undefined} className={`flex h-11 items-center gap-1.5 border-b-[3px] text-[14px] ${tab === t && !quiz ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-transparent font-medium text-[#55657a] hover:text-[#0b1f3a]"}`}>{L[t]}<Num n={badge(t)} /></button>)}</nav>
        </div>
      </header>
      <div {...(quiz ? {} : swipe)} className={`mx-auto flex w-full flex-1 flex-col gap-4 px-4 pb-6 pt-4 sm:px-5 ${wide}`}>
        {err && <p role="alert" className="rounded-xl border border-[#e11d48] bg-white px-4 py-3 text-[14px] font-medium text-[#b4123c]">{err}</p>}
        {quiz && v.quiz ? <Quiz key="quiz" v={v} L={L} act={act} call={call} setErr={setErr} token={token} preview={preview} onHome={() => go("home")} />
          : tab === "home" ? <Home v={v} L={L} lang={lang} tag={tag} day={day} act={act} go={go} startQuiz={startQuiz} brand={brand} />
          : tab === "plan" ? <PlanTab key={stage ?? "p"} v={v} L={L} lang={lang} tag={tag} when={day} start={stage} token={token} />
          : tab === "approve" ? (one ? <Approve key={one.id} a={one} L={L} act={act} call={call} setErr={setErr} preview={preview} token={token} onBack={() => setOpen(null)} /> : <Approvals v={v} L={L} day={day} onOpen={(id) => { setOpen(id); window.scrollTo({ top: 0 }); }} />)
          : <Chat v={v} L={L} tag={tag} day={day} act={act} call={call} setErr={setErr} token={token} preview={preview} go={go} />}
        {brand.powered && tab !== "messages" && <p className="mt-auto pt-3 text-center text-[12px] text-[#55657a]">{L.sentWith} <b className="text-[#0b1f3a]">Bright</b><b className="text-[#c2410c]">Pro</b></p>}
      </div>
      <nav aria-label={L.menu} className="sticky bottom-0 z-10 flex border-t border-[#e3e9ec] bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">{TABS.map((t) => (
        <button key={t} type="button" onClick={() => go(t)} aria-current={tab === t && !quiz ? "page" : undefined} className={`relative flex min-h-[58px] flex-1 flex-col items-center justify-center gap-[3px] text-[12px] ${tab === t && !quiz ? "font-semibold text-[#0f766e]" : "font-medium text-[#55657a]"}`}><Icon n={icon[t]} size={21} />{L[t]}<span className="absolute left-1/2 top-1.5 ml-2"><Num n={badge(t)} /></span></button>))}</nav>
    </main>
  );
}

// ---------- Archivos: se aligeran en el teléfono y suben directo al almacén con un permiso de un solo uso ----------
function useUp(call: (p: Record<string, unknown>) => Promise<Record<string, unknown> | null>, L: Tx, setErr: (s: string) => void, preview: boolean, start: SeoFile[] = []): Up {
  const [list, setList] = useState<SeoFile[]>(start);
  const [busy, setBusy] = useState(false);
  const add = async (input: FileList | File[] | Ready | null) => {
    if (!input || busy) return;
    if (preview) return setErr(L.preview);
    const raw = "blob" in input ? null : Array.from(input as ArrayLike<File>);
    if (raw && !raw.length) return;
    if (list.length + (raw?.length ?? 1) > 10) return setErr(L.eMax);
    setBusy(true); setErr("");
    try {
      const ready: Ready[] = [];
      if (!raw) ready.push(input as Ready);
      else for (const f of raw) { const r = await prepare(f); if (typeof r === "string") { setErr(r === "big" ? L.eBig : L.eType); return; } ready.push(r); }
      const j = await call({ do: "upload", mimes: ready.map((r) => r.mime) });
      const slots = (j?.slots ?? []) as { path: string; url: string }[];
      if (slots.length !== ready.length) return;
      const ok = await Promise.all(ready.map((r, i) => fetch(slots[i].url, { method: "PUT", headers: { "Content-Type": r.mime, "x-upsert": "false" }, body: r.blob }).then((x) => x.ok, () => false)));
      if (ok.some((x) => !x)) return setErr(L.eNet);
      setList((l) => [...l, ...ready.map((r, i) => ({ path: slots[i].path, name: r.name, mime: r.mime, url: URL.createObjectURL(r.blob) }))]);
    } finally { setBusy(false); }
  };
  return { list, busy, add, drop: (p) => setList((l) => l.filter((x) => x.path !== p)), clear: () => setList([]), set: setList };
}
const slim = (l: SeoFile[]) => l.map(({ path, name }) => ({ path, name }));
function Chosen({ up, L }: { up: Up; L: Tx }) {
  if (!up.list.length && !up.busy) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2">
      {up.list.map((f) => <li key={f.path} className={`relative ${isImg(f) ? "" : "w-full"}`}>
        {isImg(f) ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.url} alt={f.name} className="h-16 w-16 rounded-xl border border-[#e3e9ec] object-cover" /> : f.mime.startsWith("audio/") ? <audio controls src={f.url} aria-label={L.voiceNote} className="h-11 w-[calc(100%-44px)]" /> : <span className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#cfd8dd] pl-3 pr-12 text-[13.5px]"><Icon n="file" size={17} /><span className="min-w-0 truncate">{f.name}</span></span>}
        <button type="button" onClick={() => up.drop(f.path)} aria-label={`${L.remove}: ${f.name}`} className={`absolute flex items-center justify-center rounded-full ${isImg(f) ? "-right-2 -top-2 h-7 w-7 bg-[#0b1f3a] text-white" : "right-0 top-0 h-11 w-11 text-[#55657a]"}`}><Icon n="x" size={isImg(f) ? 13 : 17} width={2.4} /></button></li>)}
      {up.busy && <li role="status" className={sub}>{L.up}</li>}
    </ul>
  );
}
function Pick({ up, label, children, className, multiple = true, pdf }: { up: Up; label: string; children: React.ReactNode; className: string; multiple?: boolean; pdf?: boolean }) {
  return <label className={`${className} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-[#0f766e] ${up.busy ? "opacity-60" : ""}`}><input type="file" aria-label={label} accept={`image/*${pdf ? ",application/pdf" : ""}`} multiple={multiple} disabled={up.busy} className="sr-only" onChange={(e) => { up.add(e.target.files ? Array.from(e.target.files) : null); e.target.value = ""; }} />{children}</label>;
}

// ---------- Inicio ----------
function Home({ v, L, lang, tag, day, act, go, startQuiz, brand }: { v: PortalView; L: Tx; lang: Lang; tag: string; day: (s: string) => string; act: Act; go: (t: Tab, id?: string | null, s?: number | null) => void; startQuiz: () => void; brand: PortalBrand }) {
  const [how, setHow] = useState<AccessKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const mail = v.access_email ?? "", names = accessHow(lang, mail || brand.company);
  const waiting = v.approvals.filter((a) => a.status === "waiting"), left = v.photos ? Math.max(1, v.photos.want - v.photos.got) : 0, quizOn = Boolean(v.quiz && !v.quiz_done);
  const n = waiting.length + v.access.length + (v.photos ? 1 : 0) + (quizOn ? 1 : 0);
  const row = (icon: IconName, a: string, b: string, onClick: () => void, key: string, expanded?: boolean) => (
    <button key={key} type="button" onClick={onClick} aria-expanded={expanded} className="group grid w-full grid-cols-[22px_minmax(0,1fr)_16px] items-center gap-3 border-t border-[#edf1f3] py-3 text-left"><Icon n={icon} size={20} color="#97480c" /><span className="min-w-0"><span className="block break-words text-[14px] font-medium group-hover:text-[#0f766e]">{a}</span><span className={`block ${sub}`}>{b}</span></span><span className={`text-[#7b8b9a] transition-transform ${expanded ? "rotate-90" : ""}`}><Icon n="right" /></span></button>);
  return (<>
    <NowCard v={v} L={L} lang={lang} />
    <PlanCard v={v} L={L} tag={tag} onStage={(i) => go("plan", null, i)} />
    <BizCard v={v} L={L} tag={tag} />
    <ReportsCard v={v} L={L} tag={tag} />
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
    <section className={card}>
      <h2 className={`${h2} ${n ? "mb-2" : ""}`}>{n ? L.need(n) : L.needNone}</h2>
      {!n && <p className="mt-1 text-[13.5px] text-[#55657a]">{L.needNoneS}</p>}
      {waiting.map((a) => row("file", L.apr(a.title), L.since(day(a.at).toLowerCase()), () => go("approve", a.id), a.id))}
      {v.access.map((k) => <div key={k}>{row("key", L.acc(names[k].name), L.accS, () => setHow(how === k ? null : k), k, how === k)}
        {how === k && <div className="mb-3 space-y-3 rounded-xl bg-[#f4f7f8] p-4">
          <h3 className="text-[13.5px] font-semibold">{L.accHow}</h3><p className="text-[14px] leading-relaxed">{names[k].how.charAt(0).toUpperCase() + names[k].how.slice(1)}</p>
          {mail && <div className="flex items-center justify-between gap-3 rounded-xl border border-[#cfd8dd] bg-white py-1.5 pl-3.5 pr-1.5"><span className="min-w-0"><span className={`block ${sub}`}>{L.accMail}</span><span className="block break-all text-[14px] font-semibold">{mail}</span></span><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(mail); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* se copia a mano */ } }} className="min-h-[40px] shrink-0 rounded-lg px-3 text-[13px] font-semibold text-[#0f766e]">{copied ? L.copied : L.copy}</button></div>}
          <button type="button" disabled={busy} className={navy} onClick={async () => { setBusy(true); if (await act({ do: "access", key: k })) setHow(null); setBusy(false); }}><Icon n="check" width={2.4} />{L.accDone}</button>
        </div>}</div>)}
      {v.photos && row("image", L.pho(left), [v.photos.got ? L.phoGot(v.photos.got, v.photos.want) : L.phoS, v.photos.note].filter(Boolean).join(" · "), () => go("messages"), "photos")}
      {quizOn && row("quiz", L.qz, L.qzS(v.quiz!.filter(answered).length, v.quiz!.length), startQuiz, "quiz")}
    </section>
    <Latest v={v} L={L} lang={lang} when={day} onAll={() => go("plan")} />
    </div>
    {v.quiz && v.quiz_done && <button type="button" onClick={startQuiz} className={`${line} sm:mx-auto sm:max-w-[340px]`}><Icon n="pencil" />{L.edit}</button>}
  </>);
}

// ---------- Aprobar ----------
const Status = ({ s, L }: { s: string; L: Tx }) => <OutlineTag tone={s === "approved" ? "green" : "orange"}>{L.st[s]}</OutlineTag>;
function Approvals({ v, L, day, onOpen }: { v: PortalView; L: Tx; day: (s: string) => string; onOpen: (id: string) => void }) {
  const waiting = v.approvals.filter((a) => a.status === "waiting"), rest = v.approvals.filter((a) => a.status !== "waiting");
  const list = (l: PortalView["approvals"]) => <ul>{l.map((a) => <li key={a.id}><button type="button" onClick={() => onOpen(a.id)} className="group flex w-full items-center gap-3 border-t border-[#edf1f3] py-3 text-left"><span className="min-w-0 flex-1"><span className="block break-words text-[14px] font-medium group-hover:text-[#0f766e]">{a.title}</span><span className={sub}>{day(a.answered_at ?? a.at)}</span></span>{a.status !== "waiting" && <Status s={a.status} L={L} />}<span className="text-[#7b8b9a]"><Icon n="right" /></span></button></li>)}</ul>;
  return (<>
    {waiting.length ? <section className={card}><h2 className={`${h2} mb-2`}>{L.toApprove}</h2>{list(waiting)}</section> : <section className={`${card} py-10 text-center`}><h2 className={h2}>{L.nothing}</h2><p className="mt-1 text-[13.5px] text-[#55657a]">{L.nothingS}</p></section>}
    {rest.length > 0 && <section className={card}><h2 className={`${h2} mb-2`}>{L.before}</h2>{list(rest)}</section>}
  </>);
}
type Call = (p: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
function Approve({ a, L, act, call, setErr, preview, token, onBack }: { a: PortalView["approvals"][number]; L: Tx; act: Act; call: Call; setErr: (s: string) => void; preview: boolean; token: string; onBack: () => void }) {
  const key = `bp-seo-ap-${token.slice(0, 8)}-${a.id}`;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState<"" | "approve" | "changes">("");
  const up = useUp(call, L, setErr, preview);
  useEffect(() => { setNote(keep.get(key)); }, [key]);
  async function send(what: "approve" | "changes") {
    if (busy || up.busy) return;
    if (what === "changes" && !note.trim() && !up.list.length) return setErr(L.eChange);
    setBusy(what);
    if (await act({ do: what, id: a.id, body: note, files: slim(up.list) })) { keep.set(key, ""); setDone(what); window.scrollTo({ top: 0 }); }
    setBusy("");
  }
  if (done) return <section role="status" className={`${card} flex flex-col items-center py-10 text-center`}><Icon n="check" size={40} color="#0f766e" width={2.2} /><h2 className="mt-3 text-[18px] font-semibold">{done === "approve" ? L.okDone : L.chDone}</h2><p className="mb-6 mt-1 text-[14px] text-[#55657a]">{done === "approve" ? L.okDoneS : L.chDoneS}</p><button type="button" onClick={onBack} className={line}>{L.back}</button></section>;
  return (<>
    <section className={`${card} space-y-3`}>
      <Files files={a.files} closeLabel={L.close} voiceLabel={L.voiceNote} />
      <div><Status s={a.status} L={L} /></div>
      {a.note && <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#33445a]">{a.note}</p>}
      {a.url && <a href={a.url} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-[#0f766e]"><Icon n="link" size={18} />{L.open}</a>}
      {a.status !== "waiting" && a.answer && <p className="whitespace-pre-wrap break-words rounded-xl bg-[#f4f7f8] px-4 py-3 text-[14px]">{a.answer}</p>}
    </section>
    {a.status === "waiting" && <>
      <section className={`${card} space-y-2`}><label className="block text-[14px] font-semibold">{L.changeQ}<textarea rows={3} maxLength={3500} value={note} onChange={(e) => { setNote(e.target.value); keep.set(key, e.target.value); }} placeholder={L.changePh} className={`mt-2 font-normal ${area}`} /></label>
        <Chosen up={up} L={L} /><Pick up={up} label={L.addPhoto} className="flex min-h-[44px] w-fit items-center gap-2 text-[14px] font-semibold text-[#0f766e]"><Icon n="image" size={19} />{L.addPhoto}</Pick></section>
      <div className="grid gap-2.5">
        <button type="button" onClick={() => send("approve")} disabled={Boolean(busy) || up.busy} className={`${big} border-[#0f766e] bg-[#0f766e] text-white hover:bg-[#0b5f58]`}><Icon n="check" width={2.4} />{L.ok}</button>
        <button type="button" onClick={() => send("changes")} disabled={Boolean(busy) || up.busy} className={line}>{L.askChange}</button></div>
    </>}
  </>);
}

// ---------- Mensajes ----------
function Chat({ v, L, tag, day, act, call, setErr, token, preview, go }: { v: PortalView; L: Tx; tag: string; day: (s: string) => string; act: Act; call: Call; setErr: (s: string) => void; token: string; preview: boolean; go: (t: Tab, id?: string | null) => void }) {
  const key = `bp-seo-msg-${token.slice(0, 8)}`;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const up = useUp(call, L, setErr, preview);
  const end = useRef<HTMLDivElement>(null);
  const last = v.messages[v.messages.length - 1]?.id;
  useEffect(() => { setText(keep.get(key)); }, [key]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [last]);
  const time = (iso: string) => !day(iso) ? "" : `${day(iso)}, ${new Date(iso).toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" })}`;
  async function send() {
    if (busy || up.busy || (!text.trim() && !up.list.length)) return;
    setBusy(true);
    if (await act({ do: "message", body: text, files: slim(up.list) })) { setText(""); keep.set(key, ""); up.clear(); }
    setBusy(false);
  }
  const left = v.photos ? Math.max(1, v.photos.want - v.photos.got) : 0;
  return (<>
    <div className="flex flex-1 flex-col justify-end gap-3.5">
      {!v.messages.length && <p className="m-auto max-w-[260px] py-10 text-center text-[14px] text-[#55657a]">{L.noMsg}</p>}
      {v.messages.map((m) => { const a = m.approval_id ? v.approvals.find((x) => x.id === m.approval_id) : undefined, note = L.k[m.kind]; return (
        <div key={m.id} className={`max-w-[84%] ${m.mine ? "self-end" : "self-start"}`}>
          {(m.kind !== "access" && m.body || note) && <div className={`rounded-2xl px-[15px] py-[11px] text-[14px] leading-[1.45] ${m.mine ? "bg-[#0b1f3a] text-white" : "bg-[#e7eef1]"}`}>
            {note && <span className="block font-semibold">{note}{a ? `: ${a.title}` : ""}</span>}
            {m.body && m.kind !== "access" && <span className="whitespace-pre-wrap break-words">{m.body}</span>}
            {m.kind === "ask" && a?.status === "waiting" && <button type="button" onClick={() => go("approve", a.id)} className="mt-2 flex min-h-[40px] items-center rounded-[10px] bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white">{L.see}</button>}
          </div>}
          {m.files.length > 0 && <div className="mt-1.5"><Files files={m.files} closeLabel={L.close} voiceLabel={L.voiceNote} right={m.mine} /></div>}
          <p className={`mt-1 text-[12px] text-[#55657a] ${m.mine ? "text-right" : ""}`}>{m.author ? `${m.author} · ` : ""}{time(m.at)}</p>
        </div>); })}
      <div ref={end} className="scroll-mb-40" />
    </div>
    <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] -mx-4 -mb-6 space-y-2 border-t border-[#e3e9ec] bg-[#f6f8f9] px-4 py-3 sm:bottom-0">
      {v.photos && <p className="text-[13px] font-medium text-[#97480c]">{L.pho(left)}{v.photos.note ? `: ${v.photos.note}` : ""}</p>}
      <Chosen up={up} L={L} />
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2">
        <Pick up={up} label={L.photo} pdf className="flex h-[46px] w-11 shrink-0 items-center justify-center rounded-xl text-[#0f766e]"><Icon n="image" size={24} /></Pick>
        <textarea aria-label={L.write} placeholder={L.write} rows={1} maxLength={3500} value={text} onChange={(e) => { setText(e.target.value); keep.set(key, e.target.value); }} style={{ height: Math.min(140, 46 + 22 * (text.split("\n").length - 1 + Math.floor(text.length / 34))) }} className={`min-w-0 flex-1 resize-none !py-2.5 ${area}`} />
        <button type="submit" aria-label={L.send} disabled={busy || up.busy || (!text.trim() && !up.list.length)} className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[13px] bg-[#0b1f3a] text-white disabled:opacity-50"><Icon n="send" size={20} /></button>
      </form>
    </div>
  </>);
}

// ---------- Cuestionario: una pregunta a la vez; cada respuesta se guarda al pasar a la siguiente ----------
function Quiz({ v, L, act, call, setErr, token, preview, onHome }: { v: PortalView; L: Tx; act: Act; call: Call; setErr: (s: string) => void; token: string; preview: boolean; onHome: () => void }) {
  const qs = v.quiz ?? [];
  const [i, setI] = useState(() => Math.max(0, qs.findIndex((q) => !answered(q))));
  const [done, setDone] = useState(false);
  const q = qs[Math.min(i, qs.length - 1)];
  if (done) return <section role="status" className={`${card} flex flex-col items-center py-10 text-center`}><Icon n="check" size={40} color="#0f766e" width={2.2} /><h2 className="mt-3 text-[18px] font-semibold">{L.qDone}</h2><p className="mb-6 mt-1 text-[14px] text-[#55657a]">{L.qDoneS}</p><button type="button" onClick={onHome} className={line}>{L.goHome}</button></section>;
  return (<>
    <p className="text-[13.5px] text-[#55657a]">{L.qOf(i + 1, qs.length)}</p>
    <div aria-hidden="true" className="h-[7px] overflow-hidden rounded-full bg-[#e8edf0]"><div className="h-full rounded-full bg-[#0f766e] transition-[width] duration-300" style={{ width: `${((i + 1) / qs.length) * 100}%` }} /></div>
    <Question key={q.id} q={q} L={L} act={act} call={call} setErr={setErr} token={token} preview={preview} last={i === qs.length - 1} any={qs.some((x) => x.id !== q.id && answered(x))} doneBefore={v.quiz_done}
      onPrev={i ? () => setI(i - 1) : undefined} onLater={onHome} onNext={() => { if (i < qs.length - 1) { setI(i + 1); window.scrollTo({ top: 0 }); } else setDone(true); }} />
  </>);
}
function Question({ q, L, act, call, setErr, token, preview, last, any, doneBefore, onPrev, onNext, onLater }: { q: QuizQ; L: Tx; act: Act; call: Call; setErr: (s: string) => void; token: string; preview: boolean; last: boolean; any: boolean; doneBefore: boolean; onPrev?: () => void; onNext: () => void; onLater: () => void }) {
  const key = `bp-seo-qz-${token.slice(0, 8)}-${q.id}`;
  const [a, setA] = useState(q.a);
  const [busy, setBusy] = useState(false);
  const up = useUp(call, L, setErr, preview, q.files);
  useEffect(() => { const d = keep.get(key); if (d) setA(d); }, [key]);
  const rec = useVoice(up.add, () => setErr(L.eMic));
  const same = useMemo(() => JSON.stringify(slim(q.files)), [q.files]);
  // Guarda solo si cambió algo
  async function save() {
    if (a.trim() === q.a.trim() && JSON.stringify(slim(up.list)) === same) return true;
    const ok = await act({ do: "answer", id: q.id, body: a, files: slim(up.list) });
    if (ok) keep.set(key, "");
    return ok;
  }
  async function go(where: "next" | "prev" | "later") {
    if (busy || up.busy || rec.on) return;
    if (preview) return where === "later" ? onLater() : where === "prev" ? onPrev?.() : last ? onLater() : onNext();
    if (where === "next" && last && !any && !a.trim() && !up.list.length) return setErr(L.eOne);
    setBusy(true);
    const ok = await save() && (where !== "next" || !last || doneBefore || await act({ do: "quiz_done" }));
    setBusy(false);
    if (ok) (where === "next" ? onNext : where === "prev" ? onPrev! : onLater)();
  }
  const wait = busy || up.busy || rec.on;
  return (<>
    <section className={card}>
      <h2 className="text-[18px] font-semibold leading-snug">{q.q}</h2>{q.hint && <p className="mt-2 text-[14px] text-[#55657a]">{q.hint}</p>}
      <textarea aria-label={q.q} rows={6} maxLength={4000} value={a} onChange={(e) => { setA(e.target.value); keep.set(key, e.target.value); }} placeholder={L.ansPh} className={`mb-3 mt-3.5 ${area}`} />
      <Chosen up={up} L={L} />
      <div className="mt-3 grid gap-2.5">
        {rec.can && <button type="button" onClick={rec.on ? rec.stop : rec.start} disabled={busy || up.busy} className={`${big} !min-h-[48px] !text-[14px] ${rec.on ? "border-[#b4123c] bg-white text-[#b4123c]" : "border-[#0f766e] bg-white text-[#0f766e]"}`}><Icon n={rec.on ? "stop" : "mic"} size={18} />{rec.on ? L.stop(rec.time) : L.voice}</button>}
        <Pick up={up} label={L.addPhoto} className={`${line} !min-h-[48px] !text-[14px]`}><Icon n="image" size={18} />{L.addPhoto}</Pick>
      </div>
    </section>
    <div className="grid gap-2.5">
      <div className="flex gap-2.5">{onPrev && <button type="button" onClick={() => go("prev")} disabled={wait} aria-label={L.back} className={`${line} !w-[56px] shrink-0 !px-0`}><Icon n="left" size={19} /></button>}<button type="button" onClick={() => go("next")} disabled={wait} className={navy}>{last ? L.finish : L.next}</button></div>
      <button type="button" onClick={() => go("later")} disabled={wait} className="min-h-[44px] text-[14px] font-medium text-[#55657a]">{L.later}</button>
    </div>
  </>);
}
// Nota de voz con el micrófono del teléfono (hasta 3 minutos)
function useVoice(add: (r: Ready) => void, fail: () => void) {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const [s, setS] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; setCan(typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia)); return () => { alive.current = false; if (rec.current?.state === "recording") rec.current.stop(); }; }, []);
  useEffect(() => { if (!on) return; const t = setInterval(() => setS((x) => { if (x >= 179 && rec.current?.state === "recording") rec.current.stop(); return x + 1; }), 1000); return () => clearInterval(t); }, [on]);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/mp4;codecs=mp4a.40.2", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 }), parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setOn(false);
        const mime = (r.mimeType || type || "audio/webm").split(";")[0];
        if (parts.length) add({ blob: new Blob(parts, { type: mime }), name: "voz", mime });
      };
      rec.current = r; setS(0); r.start(); setOn(true);
    } catch { fail(); }
  };
  return { can, on, start, stop: () => { if (rec.current?.state === "recording") rec.current.stop(); }, time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` };
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import { docLangOf } from "@/lib/doc-lang";
import { OutlineTag } from "@/components/AppIcons";
import { useToday } from "@/components/Clock";
import { useNotifications } from "@/components/NotificationsProvider";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import type { SeoMember } from "@/lib/seo";
import { InboxRow, MsgKind, SeoApproval, SeoFile, SeoThreadData, answered, portalPath } from "@/lib/seo-portal";
import { ClientDot, Icon, IconName, PAGE, clientHref, sCard, sH2, sInput, sLink, sPri, sSec, sSub, useCopy, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import { Files } from "@/components/seo/Files";
import TaskWindow, { ClientName } from "@/components/seo/TaskWindow";
import { Attached, AttachButton, useAttach } from "@/components/seo/Attach";
import { ApprovalWindow, PhotosWindow, QuizWindow, RemindWindow, useSeoUrls } from "@/components/seo/MessageWindows";
import { MarketingArt } from "@/components/AppIcons";

const URL_OF = "/dashboard/marketing/messages";
type WinName = "approval" | "photos" | "quiz" | "remind" | "pending" | "new" | null;

// =====================================================================
// Paso M.5b · Mensajes: a la izquierda los clientes, en medio la conversación, a la derecha lo que falta de su parte.
// En el celular: primero la lista y luego la conversación; "Pendiente" abre en ventana.
// =====================================================================
export default function SeoMessages({ companyId, company, inbox, first, clients, team, ask, send }: { companyId: string; company: string; inbox: InboxRow[]; first: SeoThreadData | null; clients: ClientName[]; team: SeoMember[]; ask?: string; send?: boolean }) {
  const sel = clients.find((c) => c.id === useSearchParamsClient())?.id ?? null;
  const [rows, setRows] = useState(inbox);
  const [d, setD] = useState(first);
  const [fail, setFail] = useState(false);
  const [win, setWin] = useState<WinName>(null);
  const [preset, setPreset] = useState<{ task_id?: string; title?: string; url?: string } | undefined>();
  const [task, setTask] = useState<{ title: string; note: string } | null>(null);
  const [toast, say] = useSeoToast();
  const now = useToday(), today = d?.today ?? now;
  const f = useSeoFmt(today), t = f.t;
  const copy = useCopy(say);
  const bell = useNotifications();
  const limit = useRef(100), turn = useRef(0), selRef = useRef(sel);
  selRef.current = sel;

  const loadInbox = useCallback(async () => { const { data, error } = await createClient().rpc("seo_inbox", { p_company: companyId }); if (!error && data) setRows(data as InboxRow[]); }, [companyId]);
  const loadThread = useCallback(async () => {
    const id = selRef.current;
    if (!id) return;
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_thread", { p_client: id, p_read: document.visibilityState === "visible", p_limit: limit.current });
    if (me !== turn.current || id !== selRef.current) return;
    setFail(Boolean(error));
    if (!error && data) { setD(data as SeoThreadData); setRows((l) => l.map((r) => (r.id === id ? { ...r, unread: 0 } : r))); }
  }, []);
  // Una acción mueve varias tablas y cada una avisa: se juntan en una sola petición
  const soon = useRef<ReturnType<typeof setTimeout>>();
  const reload = useCallback(() => { clearTimeout(soon.current); soon.current = setTimeout(() => { loadInbox(); loadThread(); }, 180); }, [loadInbox, loadThread]);
  useEffect(() => () => clearTimeout(soon.current), []);
  // Cambiar de cliente: se pide su conversación (y queda leída)
  useEffect(() => { limit.current = 100; setFail(false); setWin(null); loadThread(); }, [sel, loadThread]);
  useLive(["seo_messages", "seo_approvals", "seo_links", "seo_clients", "seo_tasks"], reload);
  useEffect(() => { const s = () => { if (document.visibilityState === "visible") loadThread(); }; document.addEventListener("visibilitychange", s); return () => document.removeEventListener("visibilitychange", s); }, [loadThread]);
  // Ver la conversación apaga su aviso en la campana
  const mine = (bell?.items ?? []).filter((n) => sel && n.href === `${URL_OF}?client=${sel}`).map((n) => n.key).join();
  const markRead = bell?.markRead;
  useEffect(() => { if (mine && markRead && document.visibilityState === "visible") markRead(mine.split(",")); }, [mine, markRead]);
  // Viene de una tarea: abre "Pedir aprobación" ya con ella
  const asked = useRef(false);
  useEffect(() => { if (asked.current || !d || d.client.id !== sel || !send) return; asked.current = true; setWin("remind"); }, [send, d, sel]); // "Mandárselo" desde la ficha
  useEffect(() => { if (asked.current || !ask || !d || d.client.id !== sel) return; const x = d.tasks.find((y) => y.id === ask); asked.current = true; if (x) { setPreset({ task_id: x.id, title: x.title }); setWin("approval"); } }, [ask, d, sel]);

  const pick = (id: string | null) => { setWin(null); window.history[id && !sel ? "pushState" : "replaceState"](null, "", id ? `${URL_OF}?client=${id}` : URL_OF); };
  const th = d && d.client.id === sel ? d : null;
  const link = th ? `${typeof window === "undefined" ? "" : window.location.origin}${portalPath(th.link.token)}` : "";
  const rpc = useCallback(async (fn: string, args: Record<string, unknown>) => { const { error } = await createClient().rpc(fn, args); if (!error) reload(); return !error; }, [reload]);
  // Después de escribirle: un correo con su enlace (la base decide si toca) y se dice qué pasó
  const tell = useCallback(async (id: string) => {
    const r = await fetch("/api/seo/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: id }) }).then((x) => x.json()).catch(() => ({ why: "failed" })) as { sent?: boolean; why?: string };
    say(t(r.sent ? "msg.sentMail" : r.why === "no_email" ? "msg.sentNoMail" : r.why === "off" ? "msg.sentOff" : r.why === "recent" ? "msg.sent" : "msg.sentMailFail"));
  }, [say, t]);
  const line = (r: InboxRow) => (["text", "photos"].includes(r.kind) ? r.body ?? t("msg.nFiles", { n: r.files }) : `${t(`msg.k.${r.kind}`)}${r.title ? `: ${r.title}` : ""}`);
  const lastText = useMemo(() => th?.messages.filter((m) => m.from_client && m.body && ["text", "changes"].includes(m.kind)).pop(), [th]);
  const toTask = (body: string) => setTask({ title: body.replace(/\s+/g, " ").trim().slice(0, 160), note: body.length > 160 ? body : "" });

  const side = th && <Side d={th} f={f} link={link} copy={copy} onWin={setWin} rpc={rpc} say={say} lastText={lastText?.body ?? null} toTask={toTask} />;
  const nPend = th ? pendingOf(th).length : 0;
  return (
    <div className={`${PAGE} ${sel ? "max-lg:!px-0 max-lg:!pb-0 max-lg:!pt-0" : ""}`}>
      <header className={`mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 ${sel ? "max-lg:hidden" : ""}`}>
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold tracking-tight">{t("msg.title")}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{t("msg.sub")}</p></div>
        {clients.length > 0 && <button type="button" onClick={() => setWin("new")} className={`${sPri} max-sm:w-full`}><Icon n="plus" />{t("msg.new")}</button>}
      </header>
      {!rows.length && !sel ? (
        <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><MarketingArt size={72} /><h2 className="mt-3 text-[17px] font-bold">{t("msg.emptyT")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t("msg.emptyS")}</p>
          {clients.length ? <button type="button" onClick={() => setWin("new")} className={`mt-5 ${sPri}`}>{t("msg.new")}</button> : <Link prefetch={false} href="/dashboard/marketing/clients?new=1" className={`mt-5 ${sPri}`}>{t("newClient")}</Link>}</section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(210px,270px)_minmax(0,1fr)] xl:grid-cols-[minmax(230px,280px)_minmax(0,1fr)_minmax(250px,300px)]">
          <section aria-label={t("clients")} className={`${sCard} bp-scroll overflow-y-auto lg:max-h-[calc(100dvh-172px)] ${sel ? "max-lg:hidden" : ""}`}>
            {rows.length ? <ul>{rows.map((r) => (
              <li key={r.id} className="border-t border-[#edf1f3] first:border-t-0"><button type="button" onClick={() => pick(r.id)} aria-current={r.id === sel ? "true" : undefined} className={`grid w-full grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-[11px] px-4 py-3.5 text-left transition-colors ${r.id === sel ? "bg-[#e9f7f4]" : "hover:bg-[#f7fafb]"}`}>
                <ClientDot id={r.id} name={r.name} size={34} /><span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{r.name}</span><span className={`block truncate ${sSub} ${r.unread ? "!font-semibold !text-[#0b1f3a]" : ""}`}>{r.mine && ["text", "photos"].includes(r.kind) ? `${t("msg.you")}: ` : ""}{line(r)}</span></span>
                <span className="text-right text-[12px] text-[#55657a]">{f.stamp(r.at)}<span className="block min-h-[18px] font-bold text-[#b34a17]">{r.unread > 0 && <span aria-label={t("msg.unread", { n: r.unread })}>{r.unread}</span>}</span></span></button></li>))}</ul>
              : <p className="px-4 py-8 text-center text-[13.5px] text-[#55657a]">{t("msg.noThreads")}</p>}
          </section>
          {!sel ? <section className={`${sCard} hidden min-h-[320px] items-center justify-center px-6 text-center text-[14px] text-[#55657a] lg:flex xl:col-span-2`}>{t("msg.pick")}</section>
            : !th ? <section role="status" className={`${sCard} flex min-h-[320px] flex-col items-center justify-center gap-3 text-[14px] text-[#55657a]`}>{fail ? <>{t("loadFail")}<button type="button" onClick={loadThread} className={sSec}>{t("msg.retry")}</button></> : t("msg.loading")}</section>
            : <Thread key={th.client.id} d={th} f={f} company={company} onBack={() => pick(null)} onAsk={(p) => { setPreset(p); setWin("approval"); }} onPending={() => setWin("pending")} onQuiz={() => setWin("quiz")} nPend={nPend} toTask={toTask} say={say}
                onMore={async () => { limit.current = 2000; await loadThread(); }} onSent={() => { reload(); tell(th.client.id); }} />}
          {th && <aside className="hidden min-w-0 xl:block">{side}</aside>}
        </div>)}
      {win === "pending" && th && <FloatModal open onClose={() => setWin(null)} label={t("msg.pendingOf", { x: th.client.person })} width={480}><div className="flex shrink-0 items-center justify-between border-b border-[#e3e9ec] px-5 py-3"><h2 className="truncate text-[17px] font-bold">{th.client.name}</h2><FloatClose onClick={() => setWin(null)} label={t("msg.close")} /></div><div className="bp-scroll min-h-0 overflow-y-auto bg-[#f6f8f9] p-4 text-[#0b1f3a]">{side}</div></FloatModal>}
      {win === "new" && <NewWindow clients={clients} onPick={(id) => pick(id)} onClose={() => setWin(null)} t={t} />}
      {win === "approval" && th && <ApprovalWindow d={th} preset={preset} onClose={() => { setWin(null); setPreset(undefined); }} onDone={() => { setWin(null); setPreset(undefined); reload(); tell(th.client.id); }} />}
      {win === "photos" && th && <PhotosWindow d={th} onClose={() => setWin(null)} onDone={(m) => { setWin(null); say(m); reload(); }} />}
      {win === "quiz" && th && <QuizWindow d={th} copy={copy} onClose={() => setWin(null)} onDone={(m) => { setWin(null); say(m); reload(); }} />}
      {win === "remind" && th && <RemindWindow d={th} link={link} company={company} pending={pendingOf(th)} copy={copy} say={say} onClose={() => setWin(null)} />}
      {task && sel && <TaskWindow companyId={companyId} task={null} preset={{ client_id: sel, kind: "web", title: task.title, note: task.note }} clients={clients} team={team} today={today} onClose={() => setTask(null)} onSaved={(m) => { setTask(null); say(m); reload(); }} />}
      {toast}
    </div>
  );
}
const useSearchParamsClient = () => useSearchParams().get("client");

// Lo que falta de parte del cliente
export type Pending = { k: "approval" | "access" | "photos" | "quiz"; id: string; title?: string; told?: string; a?: number; b?: number; at?: string };
export function pendingOf(d: SeoThreadData): Pending[] {
  const l = d.link;
  return [
    ...d.approvals.filter((a) => a.status === "waiting" && !a.done).map((a): Pending => ({ k: "approval", id: a.id, title: a.title, at: a.created_at })),
    ...d.client.asked.map((k): Pending => ({ k: "access", id: k, told: l.access_told[k] })),
    ...(l.photos_want ? [{ k: "photos", id: "photos", a: l.photos_got, b: l.photos_want, title: l.photos_note ?? undefined } as Pending] : []),
    ...(l.quiz && !l.quiz_done_at ? [{ k: "quiz", id: "quiz", a: l.quiz.filter(answered).length, b: l.quiz.length } as Pending] : []),
  ];
}
type Fmt = ReturnType<typeof useSeoFmt>;
const PEND_ICON: Record<Pending["k"], IconName> = { approval: "file", access: "key", photos: "image", quiz: "quiz" };

function Side({ d, f, link, copy, onWin, rpc, say, lastText, toTask }: { d: SeoThreadData; f: Fmt; link: string; copy: (s: string) => Promise<boolean>; onWin: (w: WinName) => void; rpc: (fn: string, a: Record<string, unknown>) => Promise<boolean>; say: (m: string) => void; lastText: string | null; toTask: (s: string) => void }) {
  const t = f.t, l = d.link, c = d.client, list = pendingOf(d);
  const photos = useSeoUrls(d.photos);
  const [all, setAll] = useState(false);
  const save = async (p: Record<string, unknown>, ok: string) => say((await rpc("seo_link_save", { p_client: c.id, p })) ? ok : t("moveFail"));
  const cancel = async (p: Pending) => {
    if (!(await askConfirm({ title: t("msg.cancelQ", { x: p.k === "approval" ? p.title ?? "" : t(`msg.p.${p.k}`) }), message: t("msg.cancelMsg"), confirmLabel: t("msg.cancelYes") }))) return;
    if (p.k === "approval") say((await rpc("seo_approval_cancel", { p_id: p.id })) ? t("msg.canceled") : t("moveFail"));
    else save(p.k === "photos" ? { photos: null } : { quiz: null }, t("msg.canceled"));
  };
  const row = "flex min-h-[44px] items-center gap-[11px] border-t border-[#edf1f3] py-2 text-[13.5px]";
  return (
    <div className="grid min-w-0 gap-4">
      <section className={`${sCard} p-[18px]`}>
        <h2 className={`${sH2} mb-2.5`}>{t("msg.pendingOf", { x: c.person.split(" ")[0] })}</h2>
        {list.length ? <ul>{list.map((p) => (
          <li key={`${p.k}${p.id}`} className={row}><Icon n={PEND_ICON[p.k]} size={18} color={p.told ? "#17803d" : "#97480c"} />
            <span className="min-w-0 flex-1 break-words">{p.k === "approval" ? t("msg.pApproval", { x: p.title ?? "" }) : p.k === "access" ? t("msg.pAccess", { x: t(`acc.${p.id}`) }) : p.k === "photos" ? t("msg.pPhotos", { a: p.a!, b: p.b! }) : <button type="button" onClick={() => onWin("quiz")} className="text-left hover:text-[#0f766e]">{t("msg.pQuiz", { a: p.a!, b: p.b! })}</button>}
              <span className={`block ${sSub}`}>{p.told ? t("msg.told", { day: f.near(p.told) }) : p.k === "photos" ? p.title : p.at ? t("msg.since", { day: f.stamp(p.at) }) : null}</span></span>
            {p.k === "access" ? <Link prefetch={false} href={clientHref(c.id)} className={sLink}>{t("msg.check")}</Link> : <button type="button" onClick={() => cancel(p)} aria-label={`${t("msg.cancelYes")}: ${p.title ?? t(`msg.p.${p.k}`)}`} title={t("msg.cancelYes")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#7b8b9a] hover:bg-[#fdeef0] hover:text-[#b91c30]"><Icon n="x" size={15} width={2.2} /></button>}</li>))}</ul>
          : <p className="flex min-h-[40px] items-center gap-2.5 border-t border-[#edf1f3] pt-2 text-[13.5px]"><Icon n="check" color="#17803d" width={2.4} />{t("msg.nonePending")}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => onWin("photos")} className={`${sSec} !px-2`}>{t("msg.askPhotos")}</button>
          <button type="button" onClick={() => onWin("quiz")} className={`${sSec} !px-2`}>{t("msg.quiz")}</button>
          <button type="button" onClick={() => onWin("remind")} className={`${sSec} col-span-2 !border-[#0f766e] !text-[#0f766e]`}>{list.length ? t("msg.remind") : t("msg.share")}</button>
        </div>
      </section>
      {lastText && <section className={`${sCard} p-[18px]`}><h2 className={sH2}>{t("msg.toTask")}</h2><p className="mb-3 mt-1.5 line-clamp-3 break-words text-[13.5px] text-[#55657a]">{lastText}</p><button type="button" onClick={() => toTask(lastText)} className={sSec}><Icon n="plus" />{t("msg.makeTask")}</button></section>}
      {photos.length > 0 && <section className={`${sCard} p-[18px]`}><div className="mb-3 flex items-center justify-between gap-3"><h2 className={sH2}>{t("msg.photosOf")}</h2>{photos.length > 8 && !all && <button type="button" onClick={() => setAll(true)} className={sLink}>{t("seeN", { n: photos.length })}</button>}</div><Files small files={all ? photos : photos.slice(0, 8)} closeLabel={t("msg.close")} voiceLabel={t("msg.voice")} /></section>}
      <section className={`${sCard} p-[18px]`}>
        <div className="flex items-center justify-between gap-3"><h2 className={sH2}>{t("msg.link")}</h2><OutlineTag tone={l.is_on ? "green" : "gray"}>{t(l.is_on ? "msg.on" : "msg.off")}</OutlineTag></div>
        <p className="mb-3 mt-1 text-[13px] text-[#55657a]">{!l.is_on ? t("msg.offHint") : l.seen_at ? t("msg.seen", { day: f.stamp(l.seen_at) }) : t("msg.notSeen")}</p>
        {l.is_on ? <><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => copy(link)} className={`${sSec} !px-2`}><Icon n="copy" />{t("msg.copyLink")}</button><a href={`${portalPath(l.token)}?preview=1`} target="_blank" rel="noreferrer" className={`${sSec} !px-2`}><Icon n="eye" />{t("msg.asClient")}</a></div>
          <div className="mt-2 flex justify-between gap-3"><button type="button" onClick={async () => { if (await askConfirm({ title: t("msg.rotateQ"), message: t("msg.rotateMsg"), confirmLabel: t("msg.rotate"), tone: "danger" })) save({ rotate: true }, t("msg.rotated")); }} className={`min-h-[36px] ${sLink}`}>{t("msg.rotate")}</button><button type="button" onClick={async () => { if (await askConfirm({ title: t("msg.offQ"), message: t("msg.offMsg"), confirmLabel: t("msg.turnOff"), tone: "danger" })) save({ is_on: false }, t("msg.isOff")); }} className={`min-h-[36px] ${sLink}`}>{t("msg.turnOff")}</button></div></>
          : <button type="button" onClick={() => save({ is_on: true }, t("msg.isOn"))} className={sSec}>{t("msg.turnOn")}</button>}
      </section>
    </div>
  );
}

const draftKey = (id: string) => `bp-seo-msg-${id}`;
function Thread({ d, f, company, onBack, onAsk, onPending, onQuiz, nPend, toTask, say, onMore, onSent }: { d: SeoThreadData; f: Fmt; company: string; onBack: () => void; onAsk: (p?: { title?: string; url?: string; task_id?: string }) => void; onPending: () => void; onQuiz: () => void; nPend: number; toTask: (s: string) => void; say: (m: string) => void; onMore: () => Promise<void>; onSent: () => void }) {
  const t = f.t, c = d.client;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const at = useAttach(c.company_id, c.id, say);
  const box = useRef<HTMLDivElement>(null);
  const last = d.messages[d.messages.length - 1]?.id;
  useEffect(() => { try { setText(localStorage.getItem(draftKey(c.id)) ?? ""); } catch { /* */ } }, [c.id]);
  const write = (s: string) => { setText(s); try { if (s) localStorage.setItem(draftKey(c.id), s); else localStorage.removeItem(draftKey(c.id)); } catch { /* */ } };
  useEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [last]);
  const files = useMemo(() => [...d.messages.flatMap((m) => m.files), ...d.approvals.flatMap((a) => a.files)], [d]);
  const signed = useSeoUrls(files), urls = useMemo(() => new Map(signed.map((x) => [x.path, x.url])), [signed]);
  const withUrl = (l: SeoFile[]) => l.map((x) => ({ ...x, url: urls.get(x.path) }));
  const by = useMemo(() => new Map(d.approvals.map((a) => [a.id, a])), [d.approvals]);
  const time = (iso: string) => !f.here ? "" : `${f.stamp(iso)}, ${new Date(iso).toLocaleTimeString(f.tag, { hour: "numeric", minute: "2-digit" })}`;
  async function send() {
    if (busy || at.busy || (!text.trim() && !at.list.length)) return;
    setBusy(true);
    const { error } = await createClient().rpc("seo_msg_send", { p_client: c.id, p_body: text, p_files: at.list.map(({ path, name }) => ({ path, name })) });
    setBusy(false);
    if (error) return say(t("msg.sendFail"));
    write(""); at.clear(); onSent();
  }
  const seenId = [...d.messages].reverse().find((m) => !m.from_client && m.id <= d.link.client_read_id)?.id;
  const speaks = /^(es|en|span|engl)/i.test(c.language || "en") ? t(`speaks.${docLangOf(c.language)}`) : null;
  const askCard = (a: SeoApproval) => (
    <div className="w-[min(100%,360px)] space-y-2.5 rounded-2xl border border-[#e3e9ec] bg-white p-3.5 text-left">
      <Files files={withUrl(a.files)} closeLabel={t("msg.close")} voiceLabel={t("msg.voice")} />
      <p className="break-words text-[14px] font-semibold">{a.title}</p>
      {a.note && <p className="whitespace-pre-wrap break-words text-[13.5px] text-[#33445a]">{a.note}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><OutlineTag tone={a.status === "approved" ? "green" : a.status === "canceled" || a.done ? "gray" : "orange"}>{t(`msg.a.${a.status === "waiting" && a.done ? "closed" : a.status}`)}</OutlineTag>{a.url && <a href={a.url} target="_blank" rel="noreferrer noopener" className={sLink}>{t("msg.seePage")}</a>}</div>
      {a.status === "changes" && <button type="button" onClick={() => onAsk({ title: a.title, url: a.url ?? undefined, task_id: a.task_id ?? undefined })} className={`${sSec} w-full`}>{t("msg.again")}</button>}
    </div>
  );
  return (
    <section aria-label={c.name} className={`flex h-[calc(100dvh-64px)] min-h-[380px] min-w-0 flex-col overflow-hidden bg-white lg:h-[calc(100dvh-172px)] lg:rounded-2xl lg:border lg:border-[#e3e9ec]`}>
      <div className="flex shrink-0 items-center gap-2.5 border-b border-[#edf1f3] px-3 py-3 sm:px-5">
        <button type="button" onClick={onBack} aria-label={t("clients")} className="-ml-1 flex h-10 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-[#eef3f5] lg:hidden"><Icon n="left" size={20} width={2} /></button>
        <ClientDot id={c.id} name={c.name} size={32} /><div className="min-w-0 flex-1"><h2 className="truncate text-[14px] font-semibold">{c.name}</h2><p className={`truncate ${sSub}`}>{[c.person !== c.name ? c.person : null, speaks].filter(Boolean).join(" · ")}</p></div>
        <button type="button" onClick={onPending} className={`${sSec} !px-3 xl:hidden`}>{t("msg.pending")}{nPend > 0 && <b className="text-[#b34a17]">{nPend}</b>}</button>
        <Link prefetch={false} href={clientHref(c.id)} className={`${sSec} max-sm:hidden`}>{t("msg.openClient")}</Link>
      </div>
      <div ref={box} className="bp-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5"><div className="flex min-h-full flex-col justify-end gap-3.5">
        {d.more && <button type="button" onClick={onMore} className={`mx-auto min-h-[40px] ${sLink}`}>{t("msg.older")}</button>}
        {!d.messages.length && <div className="m-auto max-w-sm py-8 text-center"><p className="text-[15px] font-semibold">{t("msg.startT", { x: c.person.split(" ")[0] })}</p><p className="mt-1 text-[13.5px] text-[#55657a]">{t("msg.startS")}</p></div>}
        {d.messages.map((m) => { const a = m.approval_id ? by.get(m.approval_id) : undefined, me = !m.from_client, note = NOTE.includes(m.kind) ? t(`msg.k.${m.kind}`) : null; return (
          <div key={m.id} className={`max-w-[84%] sm:max-w-[78%] ${me ? "flex flex-col items-end self-end" : "self-start"}`}>
            {m.kind === "ask" && a ? askCard(a) : (note || m.body) ? <div className={`rounded-2xl px-[15px] py-[11px] text-[14px] leading-[1.45] ${me ? "bg-[#0b1f3a] text-white" : "bg-[#eef3f5]"}`}>
              {note && <span className="block font-semibold">{note}{a ? `: ${a.title}` : m.kind === "access" && m.body ? `: ${t(`acc.${m.body}`)}` : ""}</span>}
              {m.body && m.kind !== "access" && <span className="whitespace-pre-wrap break-words">{m.body}</span>}</div> : null}
            {m.files.length > 0 && <div className="mt-1.5"><Files files={withUrl(m.files)} closeLabel={t("msg.close")} voiceLabel={t("msg.voice")} right={me} /></div>}
            <p className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[12px] text-[#55657a]"><span>{me && m.author ? `${m.author.split(" ")[0]} · ` : ""}{time(m.created_at)}{m.id === seenId ? ` · ${t("msg.read")}` : ""}</span>
              {!me && m.body && (m.kind === "text" || m.kind === "changes") && <button type="button" onClick={() => toTask(m.body!)} className="-my-1 min-h-[28px] font-semibold text-[#0f766e] hover:text-[#0b1f3a]">{t("msg.makeTask")}</button>}
              {m.kind === "quiz_done" && d.link.quiz && <button type="button" onClick={onQuiz} className="-my-1 min-h-[28px] font-semibold text-[#0f766e] hover:text-[#0b1f3a]">{t("msg.seeAnswers")}</button>}</p>
          </div>); })}
      </div></div>
      <div className="shrink-0 space-y-2 border-t border-[#edf1f3] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
        <Attached at={at} />
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex flex-wrap items-end gap-2.5">
          <AttachButton at={at} label={t("msg.attach")} />
          <textarea aria-label={t("msg.write")} placeholder={t("msg.write")} rows={1} maxLength={3900} value={text} onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(min-width: 1024px)").matches) { e.preventDefault(); send(); } }}
            style={{ height: Math.min(150, 42 + 21 * (text.split("\n").length - 1 + Math.floor(text.length / 60))) }} className={`${sInput} !h-auto min-w-0 flex-1 basis-40 resize-none !py-2.5 font-normal`} />
          <div className="ml-auto flex gap-2.5 max-sm:w-full"><button type="button" onClick={() => onAsk()} className={`${sSec} !border-[#0f766e] !text-[#0f766e] max-sm:flex-1`}>{t("msg.askYes")}</button>
            <button type="submit" disabled={busy || at.busy || (!text.trim() && !at.list.length)} className={`${sPri} max-sm:flex-1`}><Icon n="send" />{t("msg.send")}</button></div>
        </form>
        <p className={sSub}>{!d.link.is_on ? t("msg.hintOff") : c.email ? t("msg.hintMail", { x: c.email }) : t("msg.hintNoMail")}<span className="sr-only"> {company}</span></p>
      </div>
    </section>
  );
}
const NOTE: MsgKind[] = ["approved", "changes", "quiz_done", "access"];

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function NewWindow({ clients, onPick, onClose, t }: { clients: ClientName[]; onPick: (id: string) => void; onClose: () => void; t: Fmt["t"] }) {
  const [q, setQ] = useState("");
  const list = clients.filter((c) => fold(c.name).includes(fold(q.trim())));
  return (
    <FloatModal open onClose={onClose} label={t("msg.new")} width={460}>
      <div className="flex shrink-0 items-center justify-between border-b border-[#e3e9ec] px-5 py-3.5"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{t("msg.new")}</h2><FloatClose onClick={onClose} label={t("msg.close")} /></div>
      {clients.length > 7 && <div className="shrink-0 px-5 pt-4"><input aria-label={t("search")} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} className={sInput} /></div>}
      <ul className="bp-scroll min-h-0 flex-1 overflow-y-auto px-2.5 py-2.5 text-[#0b1f3a]">{list.map((c) => <li key={c.id}><button type="button" onClick={() => { onClose(); onPick(c.id); }} className="flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2.5 text-left text-[14.5px] font-medium hover:bg-[#f0faf7]"><ClientDot id={c.id} name={c.name} /><span className="min-w-0 truncate">{c.name}</span></button></li>)}{!list.length && <li className="py-8 text-center text-[14px] text-[#55657a]">{t("noMatch")}</li>}</ul>
    </FloatModal>
  );
}

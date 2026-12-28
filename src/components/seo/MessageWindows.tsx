"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { docLangOf } from "@/lib/doc-lang";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import SelectMenu from "@/components/ui/SelectMenu";
import { SeoFile, SeoThreadData, accessHow, answered, quizExample } from "@/lib/seo-portal";
import { Icon, sInput, sLabel, sLink, sPri, sSec, sSub } from "@/components/seo/SeoBits";
import { Win } from "@/components/seo/SeoWin";
import { Files } from "@/components/seo/Files";
import { AttachButton, Attached, useAttach } from "@/components/seo/Attach";
import type { Pending } from "@/components/seo/SeoMessages";
import type { AccessKey } from "@/lib/seo";

// Enlaces firmados (6 horas) de los archivos privados: se piden todos juntos y una sola vez
const cache = new Map<string, { url: string; at: number }>();
export function useSeoUrls(files: SeoFile[]): SeoFile[] {
  const [, tick] = useState(0);
  const fresh = (p: string) => { const c = cache.get(p); return c && Date.now() - c.at < 5 * 36e5 ? c.url : undefined; };
  const need = Array.from(new Set(files.map((f) => f.path))).filter((p) => !fresh(p)).join("\n");
  const asked = useRef("");
  useEffect(() => {
    if (!need || asked.current === need) return;
    asked.current = need;
    createClient().storage.from("seo-files").createSignedUrls(need.split("\n"), 6 * 3600).then(({ data }) => { for (const x of data ?? []) if (x.path && x.signedUrl) cache.set(x.path, { url: x.signedUrl, at: Date.now() }); tick((n) => n + 1); }, () => { asked.current = ""; });
  }, [need]);
  return files.map((f) => ({ ...f, url: fresh(f.path) }));
}

type P = { d: SeoThreadData; onClose: () => void };
export function ApprovalWindow({ d, preset, onClose, onDone }: P & { preset?: { task_id?: string; title?: string; url?: string }; onDone: () => void }) {
  const t = useTranslations("seo"), tc = useTranslations("common");
  const [v, setV] = useState({ title: preset?.title ?? "", url: preset?.url ?? "", note: "", task_id: preset?.task_id ?? "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const at = useAttach(d.client.company_id, d.client.id, setErr);
  const up = (x: Partial<typeof v>) => { setV((o) => ({ ...o, ...x })); setErr(""); };
  async function send() {
    if (at.busy || busy) return;
    if (!v.title.trim()) return setErr(t("msg.eTitle"));
    let url = v.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (url && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return setErr(t("msg.eUrl"));
    setBusy(true);
    const { error } = await createClient().rpc("seo_approval_ask", { p_client: d.client.id, p: { title: v.title, url, note: v.note, task_id: v.task_id, files: at.list.map(({ path, name }) => ({ path, name })) } });
    setBusy(false);
    if (error) setErr(tc("cantSave")); else onDone();
  }
  return (
    <Win title={t("msg.askYes")} sub={t("msg.askSub", { x: d.client.person.split(" ")[0] })} onClose={onClose} busy={busy || at.busy} err={err} save={t("msg.send")} onSubmit={send} width={600}>
      {d.tasks.length > 0 && <div><label htmlFor="ap-task" className={sLabel}>{t("msg.ofTask")}</label><SelectMenu id="ap-task" value={v.task_id} ariaLabel={t("msg.ofTask")} options={[{ value: "", label: t("msg.noTask") }, ...d.tasks.map((x) => ({ value: x.id, label: x.title, note: x.approve ? t("needsYes") : undefined }))]} onChange={(id) => up({ task_id: id, ...(!v.title.trim() || d.tasks.some((x) => x.title === v.title) ? { title: d.tasks.find((x) => x.id === id)?.title ?? "" } : {}) })} /><p className={`mt-1.5 ${sSub}`}>{t("msg.ofTaskS")}</p></div>}
      <div><label htmlFor="ap-title" className={sLabel}>{t("msg.apTitle")}</label><input id="ap-title" value={v.title} maxLength={160} onChange={(e) => up({ title: e.target.value })} placeholder={t("msg.apTitlePh")} className={sInput} autoComplete="off" /></div>
      <div><label htmlFor="ap-url" className={sLabel}>{t("msg.apUrl")}</label><input id="ap-url" type="text" inputMode="url" value={v.url} maxLength={800} onChange={(e) => up({ url: e.target.value })} placeholder="https://" className={sInput} autoComplete="off" /></div>
      <div><label htmlFor="ap-note" className={sLabel}>{t("msg.apNote")}</label><textarea id="ap-note" rows={3} maxLength={2000} value={v.note} onChange={(e) => up({ note: e.target.value })} placeholder={t("msg.apNotePh")} className={`${sInput} !h-auto resize-y py-2.5 font-normal`} /></div>
      <div className="space-y-2"><Attached at={at} /><AttachButton at={at} label={t("msg.apFiles")} text /></div>
    </Win>
  );
}

export function PhotosWindow({ d, onClose, onDone }: P & { onDone: (m: string) => void }) {
  const t = useTranslations("seo"), tc = useTranslations("common");
  const [n, setN] = useState(d.link.photos_want ?? 5), [note, setNote] = useState(d.link.photos_note ?? "");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function send() {
    if (n < 1 || n > 50) return setErr(t("msg.eN"));
    setBusy(true);
    const { error } = await createClient().rpc("seo_link_save", { p_client: d.client.id, p: { photos: { n, note } } });
    setBusy(false);
    if (error) setErr(tc("cantSave")); else onDone(t("msg.onLink"));
  }
  return (
    <Win title={t("msg.askPhotos")} sub={t("msg.askPhotosS")} onClose={onClose} busy={busy} err={err} save={t("msg.ask")} onSubmit={send} width={480}>
      <div><label htmlFor="ph-n" className={sLabel}>{t("msg.howMany")}</label><input id="ph-n" inputMode="numeric" value={n || ""} onChange={(e) => { setN(Number(e.target.value.replace(/\D/g, "").slice(0, 2))); setErr(""); }} className={`${sInput} !w-24 font-bold tabular-nums`} /></div>
      <div><label htmlFor="ph-note" className={sLabel}>{t("msg.ofWhat")}</label><input id="ph-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={t("msg.ofWhatPh")} className={sInput} autoComplete="off" /></div>
    </Win>
  );
}

export function QuizWindow({ d, copy, onClose, onDone }: P & { copy: (s: string) => Promise<boolean>; onDone: (m: string) => void }) {
  const t = useTranslations("seo"), tc = useTranslations("common");
  const sent = d.link.quiz, lang = docLangOf(d.client.language);
  const [edit, setEdit] = useState(!sent);
  const [qs, setQs] = useState(() => (sent ?? quizExample(lang)).map(({ id, q, hint }) => ({ id, q, hint })));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const files = useMemo(() => (sent ?? []).flatMap((q) => q.files), [sent]);
  const urls = new Map(useSeoUrls(files).map((f) => [f.path, f.url]));
  async function send() {
    const list = qs.filter((q) => q.q.trim());
    if (!list.length) return setErr(t("msg.eQuiz"));
    setBusy(true);
    const { error } = await createClient().rpc("seo_link_save", { p_client: d.client.id, p: { quiz: list } });
    setBusy(false);
    if (error) setErr(tc("cantSave")); else onDone(t("msg.onLink"));
  }
  if (!edit && sent) {
    const n = sent.filter(answered).length;
    return (
      <FloatModal open onClose={onClose} label={t("msg.quiz")} width={680}>
        <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{t("msg.quiz")}</h2><p className={sSub}>{d.link.quiz_done_at ? t("msg.quizDone") : t("msg.pQuiz", { a: n, b: sent.length })}</p></div><FloatClose onClick={onClose} label={tc("close")} /></div>
        <ol className="bp-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-4 text-[#0b1f3a]">{sent.map((q) => (
          <li key={q.id} className="border-t border-[#edf1f3] py-4 first:border-t-0"><h3 className="text-[14px] font-semibold">{q.q}</h3>{q.a.trim() ? <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#33445a]">{q.a}</p> : !q.files.length && <p className={`mt-1.5 ${sSub}`}>{t("msg.noAnswer")}</p>}{q.files.length > 0 && <div className="mt-2.5"><Files files={q.files.map((f) => ({ ...f, url: urls.get(f.path) }))} closeLabel={tc("close")} voiceLabel={t("msg.voice")} /></div>}</li>))}</ol>
        <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"><button type="button" onClick={() => setEdit(true)} className={`${sSec} max-sm:flex-1`}>{t("msg.editQ")}</button>{n > 0 && <button type="button" onClick={() => copy(sent.filter((q) => q.a.trim()).map((q) => `${q.q}\n${q.a.trim()}`).join("\n\n"))} className={`${sPri} max-sm:flex-1`}><Icon n="copy" />{t("msg.copyAll")}</button>}</div>
      </FloatModal>
    );
  }
  return (
    <Win title={t("msg.quiz")} sub={t("msg.quizS")} onClose={onClose} busy={busy} err={err} save={sent ? tc("save") : t("msg.sendQuiz")} onSubmit={send} width={680}>
      {qs.map((q, i) => (
        <div key={q.id} className="flex items-start gap-2 border-t border-[#edf1f3] pt-4 first:border-t-0 first:pt-0"><div className="min-w-0 flex-1 space-y-2">
          <textarea aria-label={t("msg.qN", { n: i + 1 })} placeholder={t("msg.qN", { n: i + 1 })} rows={q.q.length > 55 ? 2 : 1} value={q.q} maxLength={300} onChange={(e) => { setQs((l) => l.map((x) => (x.id === q.id ? { ...x, q: e.target.value } : x))); setErr(""); }} className={`${sInput} !h-auto resize-none py-2.5 font-semibold`} />
          <input aria-label={t("msg.qHint")} placeholder={t("msg.qHint")} value={q.hint} maxLength={300} onChange={(e) => setQs((l) => l.map((x) => (x.id === q.id ? { ...x, hint: e.target.value } : x)))} className={`${sInput} !h-10 !text-[14px] font-normal`} /></div>
          <button type="button" onClick={() => setQs((l) => l.filter((x) => x.id !== q.id))} aria-label={`${tc("delete")}: ${q.q}`} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-[#fff1f2] hover:text-[#b4123c]"><Icon n="trash" size={18} /></button></div>))}
      {qs.length < 15 && <button type="button" onClick={() => setQs((l) => [...l, { id: crypto.randomUUID().slice(0, 13), q: "", hint: "" }])} className={`min-h-[40px] ${sLink}`}>{t("msg.addQ")}</button>}
    </Win>
  );
}

// Recordatorio: el texto sale en el idioma del cliente y se manda por donde él conteste
export function RemindWindow({ d, link, company, pending, copy, say, onClose }: P & { link: string; company: string; pending: Pending[]; copy: (s: string) => Promise<boolean>; say: (m: string) => void }) {
  const t = useTranslations("seo"), tc = useTranslations("common");
  const es = docLangOf(d.client.language) === "es", first = d.client.person.split(" ")[0];
  const start = useMemo(() => {
    const names = accessHow(es ? "es" : "en", ""), list = pending.filter((p) => !p.told).map((p) => `• ${p.k === "approval" ? `${es ? "Aprobar" : "Approve"}: ${p.title}` : p.k === "access" ? `${es ? "Darnos acceso" : "Give us access"}: ${names[p.id as AccessKey].name}` : p.k === "photos" ? (es ? `Mandar ${Math.max(1, p.b! - p.a!)} fotos` : `Send ${Math.max(1, p.b! - p.a!)} photos`) : (es ? "Contestar unas preguntas" : "Answer a few questions")}`).join("\n");
    return list ? (es ? `Hola ${first}, para seguir avanzando nos falta esto de tu parte:\n${list}\n\nLo haces desde aquí, sin contraseña:\n${link}\n\n${company}` : `Hi ${first}, to keep moving we need this from you:\n${list}\n\nYou can do it here, no password:\n${link}\n\n${company}`)
      : (es ? `Hola ${first}, este es tu enlace con nosotros. Ahí ves lo que vamos haciendo, apruebas y nos escribes, sin contraseña:\n${link}\n\n${company}` : `Hi ${first}, this is your link with us. You can see what we're doing, approve things and write to us, no password:\n${link}\n\n${company}`);
  }, [d, es, first, link, company, pending]);
  const [text, setText] = useState(start);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const digits = (d.client.phone ?? "").replace(/\D/g, ""), intl = digits.length === 10 ? `1${digits}` : digits;
  async function mail() {
    setBusy(true); setErr("");
    const r = await fetch("/api/seo/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: d.client.id, remind: true }) }).then((x) => x.json()).catch(() => ({})) as { sent?: boolean; why?: string };
    setBusy(false);
    if (!r.sent) return setErr(t(r.why === "recent" ? "msg.mailRecent" : "msg.mailFail"));
    say(t("msg.mailed", { x: d.client.email ?? "" })); onClose();
  }
  const by = `${sSec} flex-1 basis-[44%]`;
  return (
    <FloatModal open onClose={onClose} label={t("msg.remind")} width={540}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{t(pending.length ? "msg.remind" : "msg.share")}</h2><p className={sSub}>{t("msg.remindS")}</p></div><FloatClose onClick={onClose} label={tc("close")} /></div>
      <div className="bp-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[#0b1f3a]">
        {!d.link.is_on && <p className="text-[13.5px] font-medium text-[#b91c30]">{t("msg.offHint")}</p>}
        <textarea aria-label={t("msg.remind")} rows={10} value={text} onChange={(e) => setText(e.target.value)} className={`${sInput} !h-auto resize-y py-3 !text-[14px] font-normal leading-relaxed`} />
        {!d.client.phone && <p className={sSub}>{t("msg.noPhone")}</p>}{!d.client.email && <p className={sSub}>{t("msg.noMail")}</p>}
        {err && <p role="alert" className="text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <a href={`https://wa.me/${intl}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className={by}>WhatsApp</a>
        <a href={`sms:${intl ? `+${intl}` : ""}?&body=${encodeURIComponent(text)}`} className={by}>{t("msg.sms")}</a>
        <button type="button" onClick={() => copy(text)} className={by}><Icon n="copy" />{t("msg.copyText")}</button>
        <button type="button" onClick={mail} disabled={busy || !d.client.email || !d.link.is_on} className={`${sPri} flex-1 basis-[44%]`}>{busy ? t("msg.sending") : t("msg.byMail")}</button>
      </div>
    </FloatModal>
  );
}

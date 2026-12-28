"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import { SeoNow, hm } from "@/lib/seo";
import { Icon, clientHref, sCard, sH2, sInput, sLabel, sPri, sSec, sSub, useInBrowser } from "@/components/seo/SeoBits";
import { OutlineTag } from "@/components/AppIcons";
import { Win, useWin } from "@/components/seo/SeoWin";

// =====================================================================
// Paso M.5b2 · Cronómetro: uno por persona. Al empezar, el cliente ve en su enlace en qué se está trabajando.
// El tiempo se queda aquí: nunca se le manda al cliente (lo cuida la base, seo_portal_get).
// =====================================================================
export type Timer = { now: SeoNow; skew: number; run: (task: string, act: string, p?: Record<string, unknown>) => Promise<string | null> };
export function useTimer(companyId: string, first: SeoNow, say: (m: string) => void, after: () => void): Timer {
  const t = useTranslations("seo"), tc = useTranslations("common");
  const [v, setV] = useState<{ now: SeoNow; skew: number }>({ now: first, skew: 0 });
  const turn = useRef(0);
  const load = useCallback(async () => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_now", { p_company: companyId });
    if (me === turn.current && !error) { const now = (data ?? null) as SeoNow; setV({ now, skew: now ? Date.now() - new Date(now.at).getTime() : 0 }); }
  }, [companyId]);
  useLive(["seo_time"], () => load());
  const run = useCallback(async (task: string, act: string, p: Record<string, unknown> = {}) => {
    const { error } = await createClient().rpc("seo_timer", { p_task: task, p_do: act, p });
    if (error) { const m = error.message.includes("url_check") ? t("tm.eUrl") : error.message.includes("BAD_STATE") ? t("tm.eState") : tc("cantSave"); if (act !== "finish" && act !== "fix") say(m); return m; }
    if (act === "start") say(t("tm.started")); else if (act === "finish") say(t("doneOk")); else if (act === "note") say(t("saved"));
    await load(); after(); return null;
  }, [t, tc, say, load, after]);
  return { ...v, run };
}

export function NowCard({ tm, showClient }: { tm: Timer; showClient: boolean }) {
  const t = useTranslations("seo"), here = useInBrowser(), n = tm.now;
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [win, setWin] = useState<"finish" | "fix" | null>(null);
  const [note, setNote] = useState(n?.note ?? "");
  useEffect(() => { setNote(n?.note ?? ""); }, [n?.task_id, n?.note]);
  useEffect(() => { if (!n) return; const x = setInterval(() => tick((y) => y + 1), 1000); return () => clearInterval(x); }, [n]);
  if (!n) return null;
  const secs = here ? Math.max(0, Math.floor((Date.now() - tm.skew - new Date(n.started_at).getTime()) / 1000)) : 0;
  const clock = `${Math.floor(secs / 3600)}:${String(Math.floor(secs / 60) % 60).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const act = async (a: string, p?: Record<string, unknown>) => { setBusy(true); await tm.run(n.task_id, a, p); setBusy(false); };
  const saveNote = () => { if (note.trim() !== (n.note ?? "")) act("note", { note }); };
  return (
    <section aria-label={t("tm.now")} className={`${sCard} !border-[#0f766e] px-5 py-[18px]`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><h2 className={sH2}>{t("tm.now")}</h2>{n.seen ? <OutlineTag tone="teal">{t("tm.seen")}</OutlineTag> : <OutlineTag tone="gray">{t("tm.unseen")}</OutlineTag>}</div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="text-[34px] font-semibold tabular-nums leading-none tracking-tight" role="timer">{here ? clock : "0:00:00"}</div>
        <div className="min-w-0 flex-1 basis-52"><p className="break-words text-[14.5px] font-semibold">{n.title}</p><p className={sSub}>{showClient && <><Link prefetch={false} href={clientHref(n.client_id, "work")} className="hover:text-[#0f766e]">{n.client}</Link> · </>}{n.before > 0 ? t("tm.total", { x: hm(n.before + secs) }) : t("tm.onlyYou")} <button type="button" onClick={() => setWin("fix")} className="min-h-[32px] font-semibold text-[#0f766e] hover:text-[#0b1f3a]">{t("tm.fix")}</button></p></div>
        <div className="flex gap-2.5 max-sm:w-full"><button type="button" disabled={busy} onClick={() => act("pause")} className={`${sSec} max-sm:h-12 max-sm:flex-1`}><Icon n="pause" width={2.2} />{t("tm.pause")}</button><button type="button" disabled={busy} onClick={() => setWin("finish")} className={`${sPri} max-sm:h-12 max-sm:flex-1`}><Icon n="check" width={2.4} />{t("tm.finish")}</button></div>
      </div>
      {secs > 8 * 3600 && <p className="mt-3 text-[13px] font-medium text-[#97480c]">{t("tm.long")}</p>}
      {n.seen && <form onSubmit={(e) => { e.preventDefault(); saveNote(); }} className="mt-4"><label htmlFor="tm-note" className={sLabel}>{t("tm.note")}</label><input id="tm-note" value={note} maxLength={200} autoComplete="off" enterKeyHint="done" onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder={t("tm.notePh")} className={sInput} /></form>}
      {win === "finish" && <FinishWindow title={n.title} url={n.url ?? ""} onSave={(p) => tm.run(n.task_id, "finish", p)} onClose={() => setWin(null)} />}
      {win === "fix" && <FixWindow start={Math.round(secs / 60)} onSave={(p) => tm.run(n.task_id, "fix", p)} onClose={() => setWin(null)} />}
    </section>
  );
}
export const withHttps = (s: string) => { const x = s.trim(); return !x || /^https?:\/\//i.test(x) ? x : `https://${x}`; };
type W = { onSave: (p: Record<string, unknown>) => Promise<string | null>; onClose: () => void };
function FinishWindow({ title, url, onSave, onClose }: W & { title: string; url: string }) {
  const t = useTranslations("seo");
  const [v, setV] = useState(url), w = useWin(onSave, onClose);
  return <Win title={t("tm.finishT")} sub={title} onClose={onClose} busy={w.busy} err={w.err} save={t("tm.finish")} onSubmit={() => w.run({ url: withHttps(v) })}>
    <div><label htmlFor="tm-url" className={sLabel}>{t("url")}</label><input id="tm-url" inputMode="url" autoCapitalize="none" autoComplete="off" maxLength={800} value={v} onChange={(e) => setV(e.target.value)} placeholder="https://" className={sInput} /><p className={`mt-1.5 ${sSub}`}>{t("urlHint")}</p></div></Win>;
}
function FixWindow({ start, onSave, onClose }: W & { start: number }) {
  const t = useTranslations("seo"), tc = useTranslations("common");
  const [h, setH] = useState(String(Math.floor(start / 60))), [m, setM] = useState(String(start % 60)), w = useWin(onSave, onClose);
  const box = (id: string, v: string, set: (s: string) => void, label: string) => <div className="flex items-center gap-2.5"><input id={id} aria-label={label} inputMode="numeric" value={v} onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 3))} className={`${sInput} !w-20 text-center !font-bold tabular-nums`} /><span className="text-[14px]">{label}</span></div>;
  return <Win title={t("tm.fixT")} sub={t("tm.fixS")} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")} width={440} onSubmit={() => { const n = Number(h || 0) * 60 + Number(m || 0); if (n > 1440) return w.setErr(t("tm.eFix")); w.run({ minutes: n }); }}><div className="flex flex-wrap gap-6">{box("fx-h", h, setH, t("tm.h"))}{box("fx-m", m, setM, t("tm.m"))}</div></Win>;
}
// Botón "Empezar" de una tarea
export function StartBtn({ tm, id, name, on }: { tm: Timer; id: string; name: string; on?: boolean }) {
  const t = useTranslations("seo");
  const [busy, setBusy] = useState(false);
  return <button type="button" disabled={busy} title={t(on ? "tm.pause" : "tm.start")} aria-label={`${t(on ? "tm.pause" : "tm.start")}: ${name}`} onClick={async () => { setBusy(true); await tm.run(id, on ? "pause" : "start"); setBusy(false); }}
    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#cfd8dd] bg-white text-[#0f766e] hover:border-[#0f766e]"}`}><Icon n={on ? "pause" : "play"} size={16} width={2} /></button>;
}

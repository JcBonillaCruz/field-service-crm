"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useOnNavy } from "@/components/header-tone";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import SelectMenu from "@/components/ui/SelectMenu";
import { HELP_EVENT, HelpTab, STATUS_TONE, SupportItem, openHelp } from "@/lib/support";

const Ask = ({ c }: { c: string }) => <svg viewBox="0 0 24 24" className={c} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.4-2.7 4.1M12 17.2h.01" /></svg>;

// Paso N.3 · Botón de Ayuda, siempre a la vista en la barra de arriba
export function HelpButton() {
  const t = useTranslations("help");
  const navy = useOnNavy();
  return (
    <button type="button" onClick={() => openHelp()} aria-label={t("button")} title={t("button")}
      className={`flex h-[30px] shrink-0 items-center justify-center gap-1.5 rounded-full px-1.5 text-[13.5px] font-semibold transition-colors sm:h-9 xl:px-2.5 ${navy ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-slate-600 hover:bg-white/70 hover:text-[#0f766e]"}`}>
      <Ask c="h-[20px] w-[20px] sm:h-[21px] sm:w-[21px]" /><span className="hidden xl:inline">{t("button")}</span>
    </button>
  );
}

// =====================================================================
// Paso N.3 · Ventana de Ayuda: abrir un ticket, sugerir algo para la app y ver lo que ya mandaste con sus respuestas.
// Se abre con el botón de arriba, desde Inicio › Ayuda, y con ?help=<solicitud> (correo y campanita).
// =====================================================================
export default function HelpHost() {
  const t = useTranslations("help");
  const locale = useLocale();
  const ask = useSearchParams()?.get("help") ?? null;
  const [tab, setTab] = useState<HelpTab | null>(null);
  const [topic, setTopic] = useState("ticket");
  const [idea, setIdea] = useState("idea_new");
  const [msg, setMsg] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"" | "sending" | "sent" | "error" | "rate">("");
  const [num, setNum] = useState<number | null>(null);
  const [mine, setMine] = useState<SupportItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<"" | "sending" | "error">("");

  const load = useCallback(async () => {
    const r = await fetch("/api/support", { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    setFailed(!j); if (j) setMine(j.items as SupportItem[]);
  }, []);
  const go = useCallback((x: HelpTab) => { setTab(x); setState(""); if (x === "mine") load(); }, [load]);
  const close = useCallback(() => setTab(null), []);

  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ tab: HelpTab; topic?: string }>).detail; setTopic(d.topic ?? "ticket"); setOpen(null); go(d.tab); };
    window.addEventListener(HELP_EVENT, on);
    return () => window.removeEventListener(HELP_EVENT, on);
  }, [go]);
  useEffect(() => {
    if (!ask) return;
    setOpen(ask); go("mine");
    const u = new URL(window.location.href); u.searchParams.delete("help"); window.history.replaceState(null, "", u);
  }, [ask, go]);
  useEffect(() => { setReply(""); setBusy(""); }, [open]);

  async function send() {
    setState("sending");
    const r = await fetch("/api/support", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: "app", kind: tab, topic: tab === "idea" ? idea : topic, message: msg, phone: tab === "idea" ? "" : phone, lang: locale, page: window.location.pathname,
        device: { w: window.innerWidth, h: window.innerHeight, ua: navigator.userAgent, online: navigator.onLine } }) }).catch(() => null);
    if (r?.ok) { setMsg(""); setNum(((await r.json().catch(() => null)) as { number?: number } | null)?.number ?? null); }
    setState(r?.ok ? "sent" : r?.status === 429 ? "rate" : "error");
  }
  async function answer(id: string) {
    setBusy("sending");
    const r = await fetch(`/api/support/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: reply }) }).catch(() => null);
    if (r?.ok) { setReply(""); await load(); setBusy(""); } else setBusy("error");
  }
  const when = (x: string) => new Date(x).toLocaleString(locale === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const label = "mt-3.5 block text-[13px] font-medium text-slate-600";
  const main = "rounded-xl bg-[#0b1f3a] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-50";

  if (!tab) return null;
  return createPortal(
    <FloatModal open onClose={close} label={t("button")} width={560}>
      <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5">
        <div><h2 className="text-[19px] font-semibold text-[#0b1f3a]">{t("title")}</h2><p className="mt-0.5 text-[13px] text-slate-500">{t("sub")}</p></div>
        <FloatClose onClick={close} label={t("close")} />
      </div>
      <div className="mx-5 mt-4 grid shrink-0 grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label={t("button")}>
        {(["ticket", "idea", "mine"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setOpen(null); go(k); }}
            className={`rounded-lg px-1.5 py-2 text-[13px] font-semibold leading-tight transition-colors ${tab === k ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500 hover:text-[#0b1f3a]"}`}>{t(`tab.${k}`)}</button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
        {tab !== "mine" && state === "sent" ? (
          <div className="py-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#e2f3ef] text-[#0f766e]"><svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
            <h3 className="mt-3 text-[18px] font-semibold text-[#0b1f3a]">{t("sentTitle")}</h3>
            {num && <p className="mt-1 text-[16px] font-bold text-[#0b1f3a]">{t(tab === "idea" ? "isIdea" : "isTicket")} #{num}</p>}
            <p className="mx-auto mt-1 max-w-sm text-[14px] text-slate-600">{t(tab === "idea" ? "sentIdea" : "sentTicket")}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => go("mine")} className="rounded-xl border border-slate-200 px-4 py-2.5 text-[14px] font-semibold text-[#0b1f3a] hover:bg-slate-50">{t("seeMine")}</button>
              <button type="button" onClick={close} className={main}>{t("done")}</button>
            </div>
          </div>
        ) : tab === "mine" ? (
          failed && !mine ? <p role="alert" className="py-8 text-center text-[14px] text-rose-600">{t("loadError")}</p>
          : !mine ? <p className="py-8 text-center text-[14px] text-slate-500">{t("loading")}</p>
          : !mine.length ? <p className="py-8 text-center text-[14px] text-slate-500">{t("none")}</p> : (
            <ul className="mt-3 divide-y divide-slate-100">
              {mine.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id} className="flex w-full items-start gap-3 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{x.message}</span>
                      <span className="block text-[12.5px] text-slate-500">{t(x.kind === "idea" ? "isIdea" : "isTicket")} #{x.number} · {when(x.updated_at)}</span>
                    </span>
                    <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_TONE[x.status] ?? ""}`}>{t(`status.${x.kind}.${x.status}`)}</span>
                  </button>
                  {open === x.id && (
                    <div className="pb-4">
                      <div className="space-y-2">
                        {[{ id: "0", from_admin: false, body: x.message, created_at: x.created_at }, ...x.messages].map((m) => (
                          <div key={m.id} className={`max-w-[88%] rounded-xl px-3.5 py-2.5 ${m.from_admin ? "bg-[#e2f3ef]" : "ml-auto bg-slate-100"}`}>
                            <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#0b1f3a]">{m.body}</p>
                            <p className="mt-0.5 text-[11.5px] text-slate-500">{m.from_admin ? "BrightPro" : t("you")} · {when(m.created_at)}</p>
                          </div>
                        ))}
                      </div>
                      <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} aria-label={t("write")} placeholder={t("write")} className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-[14px]" />
                      {busy === "error" && <p role="alert" className="mt-1 text-[13px] text-rose-600">{t("sendError")}</p>}
                      <div className="mt-2 flex justify-end"><button type="button" onClick={() => answer(x.id)} disabled={busy === "sending" || reply.trim().length < 2} className={main}>{busy === "sending" ? t("sending") : t("send")}</button></div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        ) : (
          <>
            <label className={label} htmlFor="help-topic">{t(tab === "idea" ? "ideaKind" : "topicLabel")}</label>
            <div className="mt-1">{tab === "idea"
              ? <SelectMenu id="help-topic" ariaLabel={t("ideaKind")} value={idea} onChange={setIdea} options={["idea_new", "idea_improve", "idea_text"].map((k) => ({ value: k, label: t(`topic.${k}`) }))} />
              : <SelectMenu id="help-topic" ariaLabel={t("topicLabel")} value={topic} onChange={setTopic} options={["ticket", "payments", "tutoring"].map((k) => ({ value: k, label: t(`topic.${k}`) }))} />}</div>
            <label className={label} htmlFor="help-msg">{t(tab === "idea" ? "ideaMsg" : "msg")}</label>
            <textarea id="help-msg" value={msg} onChange={(e) => setMsg(e.target.value)} rows={5} maxLength={4000} placeholder={t(tab === "idea" ? "ideaPh" : topic === "tutoring" ? "tutoringPh" : "msgPh")} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[14px]" />
            {tab === "ticket" && <>
              <label className={label} htmlFor="help-phone">{t("phone")}</label>
              <input id="help-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-[14px]" />
            </>}
            {(state === "error" || state === "rate") && <p role="alert" className="mt-2 text-[13px] text-rose-600">{t(state === "rate" ? "rate" : "sendError")}</p>}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" onClick={close} className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-slate-600 hover:bg-slate-100">{t("cancel")}</button>
              <button type="button" onClick={send} disabled={state === "sending" || msg.trim().length < 5} className={main}>{state === "sending" ? t("sending") : t("send")}</button>
            </div>
          </>
        )}
      </div>
    </FloatModal>, document.body);
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { HELP_VIDEOS } from "@/lib/help-videos";

// =====================================================================
// Paso 10i · Inicio › Ayuda: buscador, tour guiado, temas, videos cortos, preguntas frecuentes,
// tutoría y tickets de soporte (llegan por correo a soporte de BrightPro con la empresa y el correo de quien escribe).
// =====================================================================
const TOPICS = [
  { k: "start", href: "/dashboard/settings", color: "#0f766e", icon: "M5 12.5l4.5 4.5L19 7.5" },
  { k: "stripe", href: "/dashboard/settings/payments", color: "#635bff", icon: "M3 6.5h18v11H3zM3 10.5h18M7 14.5h4" },
  { k: "jobs", href: "/dashboard/jobs/schedule", color: "#2563eb", icon: "M4 5.5h16v14.5H4zM4 10h16M8.5 3v4M15.5 3v4" },
  { k: "inventory", href: "/dashboard/inventory", color: "#d97706", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" },
] as const;
const FAQ = ["payNow", "payout", "recurring", "offline", "invite", "reports"] as const;
const TOUR = [
  { k: "home", href: "/dashboard" }, { k: "jobs", href: "/dashboard/jobs/dashboard" }, { k: "assign", href: "/dashboard/jobs/assign" },
  { k: "sales", href: "/dashboard/invoices" }, { k: "pay", href: "/dashboard/settings/payments" }, { k: "reports", href: "/dashboard/jobs/reports" },
] as const;
const QUICK = [
  { k: "jobsSettings", href: "/dashboard/jobs/settings" }, { k: "team", href: "/dashboard/jobs/team" },
  { k: "notifications", href: "/dashboard/settings/account" }, { k: "payments", href: "/dashboard/settings/payments" },
] as const;

export default function HelpCenter() {
  const t = useTranslations("helpCenter");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [tour, setTour] = useState<number | null>(null);
  const [ticket, setTicket] = useState<null | "ticket" | "tutoring">(null);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const faqs = FAQ.filter((k) => words.every((w) => `${t(`faq.${k}.q`)} ${t(`faq.${k}.a`)}`.toLowerCase().includes(w)));
  const card = "rounded-2xl border border-slate-200 bg-white";

  return (
    <div className="w-full space-y-4 px-4 py-5 lg:px-8 lg:py-6">
      <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-[#0b1f3a] px-5 py-6 text-white lg:px-7">
        <div className="min-w-0 flex-[1_1_420px]">
          <h2 className="text-[21px] font-semibold">{t("title")}</h2>
          <p className="mt-1 text-[13.5px] text-slate-300">{t("sub")}</p>
          <label className="mt-4 flex h-11 max-w-xl items-center gap-2.5 rounded-xl bg-white px-3.5 text-[#0b1f3a]">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-slate-400" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" onClick={() => setTour(0)} className="rounded-xl bg-[#14b8a6] px-4 py-3 text-[14px] font-bold text-[#0b1f3a] transition-transform hover:-translate-y-0.5">▶ {t("tour")}</button>
          <button type="button" onClick={() => setTicket("ticket")} className="rounded-xl border border-slate-500 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/10">{t("openTicket")}</button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TOPICS.map((x) => (
          <Link key={x.k} prefetch={false} href={x.href} className={`${card} group flex flex-col gap-1.5 p-4 transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)]`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: x.color }}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={x.icon} /></svg>
            </span>
            <span className="text-[15px] font-semibold text-[#0b1f3a]">{t(`topic.${x.k}.title`)}</span>
            <span className="text-[13px] leading-snug text-slate-500">{t(`topic.${x.k}.text`)}</span>
            <span className="mt-1 text-[13px] font-semibold text-[#0f766e]">{t("go")} →</span>
          </Link>
        ))}
      </div>

      <section className={`${card} p-4`}>
        <div className="flex items-center justify-between gap-2"><h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("videos")}</h3><span className="text-[12.5px] text-slate-500">{t("videosSub")}</span></div>
        {HELP_VIDEOS.length ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {HELP_VIDEOS.map((v) => (
              <a key={v.url} href={v.url} target="_blank" rel="noreferrer" className="group overflow-hidden rounded-xl border border-slate-200 hover:shadow-sm">
                <span className="flex aspect-video items-center justify-center bg-[#0b1f3a] text-white"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 transition-transform group-hover:scale-110">▶</span></span>
                <span className="block px-3 py-2 text-[13px] font-semibold text-[#0b1f3a]">{v.title} <span className="font-normal text-slate-500">· {v.minutes} min</span></span>
              </a>
            ))}
          </div>
        ) : <p className="mt-2 rounded-xl bg-slate-50 px-3 py-3 text-[13px] text-slate-500">{t("videosSoon")}</p>}
      </section>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className={`${card} p-4`}>
          <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{t("faqTitle")}</h3>
          {!faqs.length ? <p className="mt-3 text-[13.5px] text-slate-500">{t("noMatch")}</p> : (
            <ul className="mt-2 divide-y divide-slate-100">
              {faqs.map((k) => (
                <li key={k}>
                  <button type="button" onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k} className="flex w-full items-center justify-between gap-3 py-3 text-left text-[14px] font-medium text-[#0b1f3a]">
                    {t(`faq.${k}.q`)}<span className={`shrink-0 text-slate-400 transition-transform ${open === k ? "rotate-90" : ""}`}>›</span>
                  </button>
                  {open === k && <p className="pb-3 text-[13.5px] leading-relaxed text-slate-600">{t(`faq.${k}.a`)}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => setTicket("tutoring")} className={`${card} p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm`}>
            <span className="block text-[15px] font-semibold text-[#0b1f3a]">{t("tutoring")}</span><span className="mt-1 block text-[13px] text-slate-500">{t("tutoringText")}</span>
            <span className="mt-2 block text-[13px] font-semibold text-[#0f766e]">{t("tutoringBtn")} →</span>
          </button>
          <button type="button" onClick={() => setTicket("ticket")} className={`${card} p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm`}>
            <span className="block text-[15px] font-semibold text-[#0b1f3a]">{t("support")}</span><span className="mt-1 block text-[13px] text-slate-500">{t("supportText")}</span>
            <span className="mt-2 block text-[13px] font-semibold text-[#0f766e]">{t("openTicket")} →</span>
          </button>
          <div className={`${card} p-4`}>
            <span className="block text-[15px] font-semibold text-[#0b1f3a]">{t("quick")}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK.map((x) => <Link key={x.k} prefetch={false} href={x.href} className="rounded-lg bg-slate-50 px-3 py-1.5 text-[13px] font-semibold text-[#0f766e] ring-1 ring-slate-200 hover:bg-[#eefaf6]">{t(`q.${x.k}`)}</Link>)}
            </div>
          </div>
        </div>
      </div>

      {tour !== null && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#0b1f3a]/50 p-3 sm:items-center" onClick={() => setTour(null)}>
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-[bp-pop-in_0.2s_ease-out]">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#0f766e]">{t("tourStep", { n: tour + 1, total: TOUR.length })}</p>
            <h3 className="mt-1 text-[18px] font-semibold text-[#0b1f3a]">{t(`tourS.${TOUR[tour].k}.title`)}</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-slate-600">{t(`tourS.${TOUR[tour].k}.text`)}</p>
            <div className="mt-4 flex gap-1">{TOUR.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= tour ? "bg-[#0f766e]" : "bg-slate-200"}`} />)}</div>
            <div className="mt-4 flex items-center gap-2">
              <Link prefetch={false} href={TOUR[tour].href} className="mr-auto text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("tourGo")} →</Link>
              {tour > 0 && <button type="button" onClick={() => setTour(tour - 1)} className="rounded-lg px-3 py-2 text-[13.5px] font-semibold text-slate-600 hover:bg-slate-100">{t("back")}</button>}
              <button type="button" onClick={() => setTour(tour < TOUR.length - 1 ? tour + 1 : null)} className="rounded-lg bg-[#0f766e] px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-[#0b5f59]">{tour < TOUR.length - 1 ? t("next") : t("done")}</button>
            </div>
          </div>
        </div>
      )}
      {ticket && <TicketModal kind={ticket} onClose={() => setTicket(null)} />}
    </div>
  );
}

function TicketModal({ kind, onClose }: { kind: "ticket" | "tutoring"; onClose: () => void }) {
  const t = useTranslations("helpCenter");
  const [topic, setTopic] = useState<"ticket" | "tutoring" | "payments">(kind);
  const [msg, setMsg] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"" | "sending" | "sent" | "error">("");
  const send = async () => {
    if (msg.trim().length < 5) return;
    setState("sending");
    const r = await fetch("/api/support", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: "app", topic, message: msg, phone, device: { w: window.innerWidth, h: window.innerHeight, ua: navigator.userAgent, online: navigator.onLine } }) }).catch(() => null);
    setState(r?.ok ? "sent" : "error");
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#0b1f3a]/50 p-3 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-[bp-pop-in_0.2s_ease-out]">
        {state === "sent" ? (
          <>
            <h3 className="text-[18px] font-semibold text-[#0b1f3a]">{t("sentTitle")}</h3>
            <p className="mt-2 text-[14px] text-slate-600">{t("sentText")}</p>
            <button type="button" onClick={onClose} className="mt-4 w-full rounded-xl bg-[#0f766e] py-2.5 text-[14px] font-semibold text-white">{t("done")}</button>
          </>
        ) : (
          <>
            <h3 className="text-[18px] font-semibold text-[#0b1f3a]">{kind === "tutoring" ? t("tutoring") : t("openTicket")}</h3>
            <label className="mt-3 block text-[13px] font-medium text-slate-600" htmlFor="tk-topic">{t("topicLabel")}</label>
            <select id="tk-topic" value={topic} onChange={(e) => setTopic(e.target.value as typeof topic)} className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-[14px]">
              <option value="ticket">{t("tk.ticket")}</option><option value="payments">{t("tk.payments")}</option><option value="tutoring">{t("tk.tutoring")}</option>
            </select>
            <label className="mt-3 block text-[13px] font-medium text-slate-600" htmlFor="tk-msg">{t("msgLabel")}</label>
            <textarea id="tk-msg" value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} placeholder={kind === "tutoring" ? t("tutoringPh") : t("msgPh")} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[14px]" />
            <label className="mt-3 block text-[13px] font-medium text-slate-600" htmlFor="tk-phone">{t("phoneLabel")}</label>
            <input id="tk-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-[14px]" />
            {state === "error" && <p role="alert" className="mt-2 text-[13px] text-rose-600">{t("sendError")}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-[13.5px] font-semibold text-slate-600 hover:bg-slate-100">{t("cancel")}</button>
              <button type="button" onClick={send} disabled={state === "sending" || msg.trim().length < 5} className="rounded-lg bg-[#0f766e] px-4 py-2 text-[13.5px] font-semibold text-white disabled:opacity-50">{state === "sending" ? t("sending") : t("send")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

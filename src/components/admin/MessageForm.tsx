"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import SearchSelect from "@/components/ui/SearchSelect";
import DatePicker from "@/components/ui/DatePicker";
import AdminIcon from "@/components/admin/AdminIcon";
import { btn, btnPrimary } from "@/components/admin/ui";
import { announceEmail } from "@/lib/announce-email";
import { ACCENT_SWATCHES, BG_SWATCHES, KIND_ICON, KIND_STYLE, NOTICE_ICONS, NoticeKind as Kind, TEXT_SWATCHES } from "@/lib/notice-kinds";
import { Clock, Icon, Notice, lookOf } from "@/components/billing/NoticeBar";

type Place = "top" | "corner" | "popup";
type Chan = "app" | "email" | "both";
type View = "desk" | "phone" | "mail";
export type Draft = { kind: Kind; title: string; body: string; placement: Place | null; countdown: boolean | null; cta_label: string | null; cta_url: string | null; video_url: string | null;
  bg_color: string | null; text_color: string | null; accent_color: string | null; icon: string | null; image_url: string | null; repeat_daily: boolean | null; via_app: boolean; via_email: boolean };
const DAYS = ["7", "15", "30", "date"];
// Combinaciones listas: fondo, texto y botón que se leen bien juntos
const THEMES: [string, string, string, string][] = [["navy", "#0b1f3a", "#ffffff", "#e8713a"], ["teal", "#0f766e", "#ffffff", "#ffffff"], ["orange", "#c2571f", "#ffffff", "#0b1f3a"], ["purple", "#5b3fa0", "#ffffff", "#facc15"], ["cream", "#fff7ed", "#0b1f3a", "#e8713a"]];
const fld = "h-11 w-full rounded-xl border border-[#dfe4e9] bg-white px-3.5 text-[14.5px] font-normal text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";
const lab = "mb-2 block text-[13px] font-bold text-[#0b1f3a]";

function Radio({ on, onPick, label, hint }: { on: boolean; onPick: () => void; label: string; hint?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="flex items-start gap-2.5 py-1 text-left">
      <span className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-[#cbd3da] bg-white"}`}>{on && <span className="h-2 w-2 rounded-full bg-white" />}</span>
      <span><span className={`block text-[14px] leading-5 ${on ? "font-bold" : "font-semibold"} text-[#0b1f3a]`}>{label}</span>{hint && <span className="block text-[12.5px] leading-snug text-[#5b6675]">{hint}</span>}</span>
    </button>
  );
}
const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 sm:p-6">
    <h2 className="mb-4 flex items-center gap-3 text-[16px] font-bold text-[#0b1f3a]"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0b1f3a] text-[13px] text-white">{n}</span>{title}</h2>
    <div className="space-y-5">{children}</div>
  </section>
);

// =====================================================================
// Mensajes del super admin (rediseño 2 ene 2027): 1) qué anuncias · 2) a quién y cómo · 3) diseño, con la vista previa al lado.
// La vista del correo es el correo de verdad (announceEmail). Antes de mandar se pregunta, y se puede mandar una prueba.
// =====================================================================
export default function MessageForm({ companies, counts, initial }: { companies: { id: string; name: string; demo?: boolean }[]; counts: Record<string, number>; initial: Draft | null }) {
  const t = useTranslations("admin");
  const m = useTranslations("adminMsg");
  const locale = useLocale() === "es" ? "es" : "en";
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initial?.kind ?? "update");
  const [to, setTo] = useState("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [chan, setChan] = useState<Chan>(initial ? (initial.via_app && initial.via_email ? "both" : initial.via_email ? "email" : "app") : "both");
  const [place, setPlace] = useState<Place>(initial?.placement ?? "popup");
  const [days, setDays] = useState("15");
  const [until, setUntil] = useState("");
  const [countdown, setCountdown] = useState(Boolean(initial?.countdown));
  const [ctaLabel, setCtaLabel] = useState(initial?.cta_label ?? "");
  const [ctaUrl, setCtaUrl] = useState(initial?.cta_url ?? "");
  const [video, setVideo] = useState(initial?.video_url ?? "");
  const [more, setMore] = useState<string[]>([...(initial?.cta_url ? ["button"] : []), ...(initial?.video_url ? ["video"] : [])]);
  const [bg, setBg] = useState(initial ? initial.bg_color ?? "" : "#0b1f3a");
  const [fg, setFg] = useState(initial ? initial.text_color ?? "" : "#ffffff");
  const [accent, setAccent] = useState(initial ? initial.accent_color ?? "" : "#e8713a");
  const [custom, setCustom] = useState(false);
  const [icon, setIcon] = useState(initial?.icon ?? "");
  const [image, setImage] = useState(initial?.image_url ?? "");
  const [daily, setDaily] = useState(Boolean(initial?.repeat_daily));
  const [uploading, setUploading] = useState(false);
  const [view, setView] = useState<View>("desk");
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState<"" | "send" | "test">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; sent?: boolean } | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const app = chan !== "email", mail = chan !== "app";
  useEffect(() => { if (view === "mail" && !mail) setView("desk"); if (view !== "mail" && !app) setView("mail"); }, [app, mail, view]);
  const end = useMemo(() => (days === "date" ? (until ? new Date(`${until}T23:59:00-06:00`) : null) : new Date(Date.now() + Number(days) * 86400000)), [days, until]);
  const nTo = to === "pick" ? picked.length : /^[0-9a-f-]{36}$/i.test(to) ? 1 : counts[to] ?? 0;
  const pickKind = (k: Kind) => { setKind(k); setCountdown(k === "soon" || k === "offer"); setPlace(k === "notice" ? "top" : k === "update" ? "popup" : "corner"); };
  const toggle = (k: string) => setMore((l) => {
    if (!l.includes(k)) return [...l, k];
    if (k === "button") { setCtaLabel(""); setCtaUrl(""); } else setVideo("");
    return l.filter((x) => x !== k);
  });

  async function upload(f: File) {
    setUploading(true); setMsg(null);
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch("/api/admin/notice/image", { method: "POST", body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setUploading(false);
    if (r?.ok && j.url) setImage(j.url); else setMsg({ ok: false, text: j.error || t("error") });
  }
  function problem() {
    if (!title.trim() || !body.trim()) return t("fillMessage");
    if (app && days === "date" && !until) return t("x.pickDate");
    if (to === "pick" && !picked.length) return t("x.pickSome");
    if (!nTo) return m("nobody");
    if (ctaUrl && !/^(https:\/\/\S+|\/\S*)$/i.test(ctaUrl.trim())) return m("badLink");
    if (video && !/^https:\/\/\S+$/i.test(video.trim())) return m("badLink");
    return "";
  }
  async function send(test: boolean) {
    setBusy(test ? "test" : "send"); setMsg(null);
    const r = await fetch("/api/admin/notice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      test, lang: locale, company: to, companies: to === "pick" ? picked : undefined, title, body, kind, placement: place, countdown: countdown && app,
      bg_color: bg || null, text_color: fg || null, accent_color: accent || null, icon: icon || null, image_url: image || null, repeat_daily: daily, via_app: app, via_email: mail,
      days: days === "date" ? 0 : Number(days), until: days === "date" ? until : "", cta_label: ctaLabel, cta_url: ctaUrl, video_url: video,
    }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(""); setAsk(false);
    if (!r?.ok) { setMsg({ ok: false, text: j.error === "mail" ? m("testFail") : t("error") }); return; }
    if (test) { setMsg({ ok: true, text: m("testOk", { e: j.to }) }); return; }
    setMsg({ ok: true, sent: true, text: m("sentOk", { n: j.companies, e: j.emailed }) });
    setTitle(""); setBody(""); setCtaLabel(""); setCtaUrl(""); setVideo(""); setImage(""); setPicked([]); setMore([]); router.refresh();
  }
  const go = (test: boolean) => { const p = problem(); if (p) { setMsg({ ok: false, text: p }); return; } if (test) send(true); else { setMsg(null); setAsk(true); } };

  const shownTitle = title || m(`ex.${kind}.t`), shownBody = body || m(`ex.${kind}.b`);
  const n: Notice = { id: "preview", title: shownTitle, body: shownBody, tone: "info", kind, placement: place, countdown: countdown && Boolean(end), cta_label: ctaLabel || null, cta_url: ctaUrl || null, video_url: video || null,
    expires_at: end ? end.toISOString() : null, bg_color: bg || null, text_color: fg || null, accent_color: accent || null, icon: icon || null, image_url: image || null };
  const look = lookOf(n);
  const themeOn = (x: (typeof THEMES)[number]) => bg === x[1] && fg === x[2] && accent === x[3];
  const pill = (on: boolean) => `whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${on ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-[#dfe4e9] bg-white text-[#334155] hover:border-[#9aa6b2]"}`;
  const views: View[] = [...(app ? (["desk", "phone"] as View[]) : []), ...(mail ? (["mail"] as View[]) : [])];

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(420px,600px)]">
      <div className="min-w-0 space-y-5">
        <Step n={1} title={m("s1")}>
          <div role="radiogroup" aria-label={m("s1")} className="grid gap-x-6 gap-y-3 sm:grid-cols-2 2xl:grid-cols-4">
            {(Object.keys(KIND_STYLE) as Kind[]).map((k) => <Radio key={k} on={kind === k} onPick={() => pickKind(k)} label={t(`x.kind.${k}`)} hint={t(`x.kindHint.${k}`)} />)}
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-3"><label htmlFor="msg-title" className={lab}>{t("msgTitle")}</label>
              {!title && !body && <button type="button" onClick={() => { setTitle(m(`ex.${kind}.t`)); setBody(m(`ex.${kind}.b`)); }} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{m("useExample")}</button>}</div>
            <input id="msg-title" className={fld} value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} placeholder={m(`ex.${kind}.t`)} />
          </div>
          <div>
            <label htmlFor="msg-body" className={lab}>{t("msgBody")}</label>
            <textarea id="msg-body" rows={7} maxLength={4000} className={`${fld} h-auto py-3 leading-relaxed`} value={body} onChange={(e) => setBody(e.target.value)} placeholder={m(`ex.${kind}.b`)} />
            <p className="mt-1.5 text-[12.5px] text-[#5b6675]">{m("listTip")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {image
              // eslint-disable-next-line @next/next/no-img-element
              ? <span className="flex items-center gap-2.5 rounded-xl border border-[#dfe4e9] py-1 pl-1 pr-3"><img src={image} alt="" className="h-9 w-16 rounded-lg object-cover" /><button type="button" onClick={() => setImage("")} className="text-[13px] font-semibold text-[#c03434]">{m("noImage")}</button></span>
              : <label className={`${btn} cursor-pointer`}><AdminIcon name="plus" size={15} />{uploading ? t("x.uploading") : m("addImage")}<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>}
            {(["button", "video"] as const).map((k) => <button key={k} type="button" onClick={() => toggle(k)} className={btn}>{!more.includes(k) && <AdminIcon name="plus" size={15} />}{m(more.includes(k) ? `rm.${k}` : `add.${k}`)}</button>)}
          </div>
          {more.includes("button") && (
            <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
              <input className={fld} value={ctaLabel} maxLength={40} onChange={(e) => setCtaLabel(e.target.value)} placeholder={t("x.btnText")} aria-label={t("x.btnText")} />
              <input className={fld} value={ctaUrl} inputMode="url" onChange={(e) => setCtaUrl(e.target.value)} placeholder={t("x.btnLink")} aria-label={t("x.btnLink")} />
            </div>
          )}
          {more.includes("video") && <input className={fld} value={video} inputMode="url" onChange={(e) => setVideo(e.target.value)} placeholder={m("videoPh")} aria-label={m("videoPh")} />}
        </Step>

        <Step n={2} title={m("s2")}>
          <div>
            <p className={lab}>{t("sendTo")}</p>
            <SearchSelect value={to} onChange={setTo} ariaLabel={t("sendTo")}
              options={[
                ...(["all", "trial", "paying", "lifetime", "quiet"] as const).map((g) => ({ value: g, label: t(`x.to.${g}`), hint: String(counts[g] ?? 0), group: t("x.groups") })),
                { value: "pick", label: t("x.pickCompanies"), hint: picked.length ? String(picked.length) : "", group: t("x.groups") },
                ...companies.map((c) => ({ value: c.id, label: c.demo ? `${c.name} · ${t("x.testCo")}` : c.name, group: t("oneCompany") })),
              ]} />
            {to === "pick" && (
              <div className="mt-2 rounded-xl border border-[#e1e5ea] p-2.5">
                <div className="mb-1.5 flex items-center justify-between px-1 text-[12.5px]">
                  <span className="font-semibold text-[#5b6675]">{t("x.pickedN", { n: picked.length })}</span>
                  <span className="flex gap-3 font-bold text-[#0f766e]"><button type="button" onClick={() => setPicked(companies.map((c) => c.id))}>{t("x.selectAll")}</button><button type="button" onClick={() => setPicked([])}>{t("x.selectNone")}</button></span>
                </div>
                <div className="grid max-h-[240px] gap-x-3 overflow-y-auto sm:grid-cols-2">
                  {companies.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-[13.5px] hover:bg-[#f7f9fa]">
                      <input type="checkbox" className="h-4 w-4 accent-[#0f766e]" checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id))} />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>{c.demo && <span className="text-[12px] text-[#6b7583]">{t("x.testCo")}</span>}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div role="radiogroup" aria-label={t("x.howArrive")}>
            <p className={lab}>{t("x.howArrive")}</p>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3">{(["both", "app", "email"] as Chan[]).map((k) => <Radio key={k} on={chan === k} onPick={() => setChan(k)} label={t(`x.ch.${k}`)} hint={t(`x.chHint.${k}`)} />)}</div>
          </div>
          {app && (
            <div className="grid gap-5 border-t border-[#eef1f4] pt-5 sm:grid-cols-2">
              <div role="radiogroup" aria-label={t("x.whereShows")}><p className={lab}>{t("x.whereShows")}</p>{(["popup", "top", "corner"] as Place[]).map((p) => <div key={p}><Radio on={place === p} onPick={() => setPlace(p)} label={m(`place.${p}`)} /></div>)}</div>
              <div>
                <p className={lab}>{t("x.showFor")}</p>
                <div className="flex flex-wrap gap-1.5">{DAYS.map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={pill(days === d)}>{d === "date" ? t("x.customDate") : t("nDays", { n: Number(d) })}</button>)}</div>
                {days === "date" && <div className="mt-2 max-w-[220px]"><DatePicker value={until} onChange={setUntil} minDate={new Date().toLocaleDateString("en-CA")} /></div>}
                <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold"><input type="checkbox" className="h-4 w-4 accent-[#0f766e]" checked={countdown} onChange={(e) => setCountdown(e.target.checked)} />{m("clock")}</label>
                <label className="mt-2 flex cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold"><input type="checkbox" className="h-4 w-4 accent-[#0f766e]" checked={daily} onChange={(e) => setDaily(e.target.checked)} />{m("daily")}</label>
              </div>
            </div>
          )}
        </Step>

        <Step n={3} title={m("s3")}>
          <div className="flex flex-wrap gap-3">
            {THEMES.map((x) => (
              <button key={x[0]} type="button" aria-pressed={themeOn(x)} onClick={() => { setBg(x[1]); setFg(x[2]); setAccent(x[3]); }} className="w-[92px] text-left">
                <span className={`flex h-14 items-end rounded-xl border p-2 ${themeOn(x) ? "border-transparent ring-2 ring-[#0f766e] ring-offset-2" : "border-[#dfe4e9]"}`} style={{ background: x[1] }}><span className="h-2.5 w-8 rounded-full" style={{ background: x[3] }} /></span>
                <span className="mt-1.5 block text-[12.5px] font-semibold text-[#334155]">{m(`theme.${x[0]}`)}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setCustom(!custom)} aria-expanded={custom} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{m(custom ? "lessDesign" : "moreDesign")}</button>
          {custom && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                {([[t("x.bgColor"), BG_SWATCHES, bg, setBg], [t("x.textColor"), TEXT_SWATCHES, fg, setFg], [t("x.btnColor"), ACCENT_SWATCHES, accent, setAccent]] as const).map(([label, list, val, set]) => (
                  <div key={label}><p className="mb-1.5 text-[12.5px] font-semibold text-[#334155]">{label}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {list.map((c) => <button key={c} type="button" aria-label={`${label} ${c}`} onClick={() => set(val === c ? "" : c)} className={`h-7 w-7 rounded-lg border ${val === c ? "ring-2 ring-[#0f766e] ring-offset-1" : "border-[#cfd6dc]"}`} style={{ background: c }} />)}
                      <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-lg border border-dashed border-[#9aa6b2]" title={t("x.anyColor")}><span className="flex h-full w-full items-center justify-center text-[14px] text-[#5b6675]">+</span>
                        <input type="color" aria-label={`${label} · ${t("x.anyColor")}`} value={val || "#0f766e"} onChange={(e) => set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" /></label>
                    </div></div>
                ))}
              </div>
              <div><p className="mb-1.5 text-[12.5px] font-semibold text-[#334155]">{t("x.icon")}</p>
                <div className="flex flex-wrap gap-1.5">{Object.keys(NOTICE_ICONS).map((k) => <button key={k} type="button" aria-label={k} aria-pressed={(icon || KIND_ICON[kind]) === k} onClick={() => setIcon(icon === k ? "" : k)} className={`flex h-10 w-10 items-center justify-center rounded-lg border bg-white text-[#334155] ${(icon || KIND_ICON[kind]) === k ? "border-[#0f766e] ring-2 ring-[#0f766e]/25" : "border-[#dfe4e9]"}`}><Icon d={NOTICE_ICONS[k]} size={18} /></button>)}</div></div>
            </div>
          )}
        </Step>

        <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5">
          {msg && <p role="status" className={`mb-4 text-[14px] font-semibold ${msg.ok ? "text-[#0f766e]" : "text-[#c03434]"}`}>{msg.text} {msg.sent && <Link href="/admin/messages?tab=sent" className="underline">{m("seeSent")}</Link>}</p>}
          {ask ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="mr-auto text-[15px] font-bold text-[#0b1f3a]">{m("sure", { n: nTo })}<span className="block text-[13px] font-normal text-[#5b6675]">{m(mail ? "sureMail" : "sureApp")}</span></p>
              <button type="button" onClick={() => setAsk(false)} className={btn}>{t("x.cancel")}</button>
              <button type="button" onClick={() => send(false)} disabled={busy !== ""} className={btnPrimary}><AdminIcon name="send" size={15} />{busy === "send" ? m("sending") : m("yesSend")}</button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {mail && <button type="button" onClick={() => go(true)} disabled={busy !== ""} className={`${btn} py-2.5`}><AdminIcon name="mail" size={15} />{busy === "test" ? m("sending") : m("test")}</button>}
              <button type="button" onClick={() => go(false)} disabled={busy !== ""} className={btnPrimary}><AdminIcon name="send" size={15} />{t("x.sendToN", { n: nTo })}</button>
            </div>
          )}
        </section>
      </div>

      <aside className="min-w-0 rounded-2xl border border-[#e6e9ed] bg-white p-4 sm:p-5 xl:sticky xl:top-20">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{m("preview")}</h2>
          <div className="flex gap-1 rounded-[11px] bg-[#eef1f4] p-1">{views.map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold ${view === v ? "bg-white text-[#0b1f3a] shadow-[0_1px_2px_rgba(11,31,58,0.1)]" : "text-[#5b6675] hover:text-[#0b1f3a]"}`}>{m(`view.${v}`)}</button>)}</div>
        </div>
        {view === "mail" ? <MailPreview html={announceEmail({ origin, lang: locale, label: t(`x.kindBadge.${kind}`), title: shownTitle, body: shownBody, bg: look.bg, ink: look.ink, accent: look.accent, accentInk: look.accentInk, image: image || null, video: video || null, cta: ctaUrl ? { label: ctaLabel || t("x.learnMore"), url: ctaUrl } : null })} title={m("view.mail")} />
          : <AppPreview n={n} phone={view === "phone"} place={place} more={t("x.seeMore")} ok={t("x.gotIt")} video={m("watch")} />}
      </aside>
    </div>
  );
}

function MailPreview({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(560);
  return <iframe ref={ref} title={title} srcDoc={html} sandbox="allow-same-origin" tabIndex={-1} onLoad={() => { const d = ref.current?.contentDocument?.documentElement; if (d) setH(Math.min(900, d.scrollHeight)); }} className="pointer-events-none w-full rounded-xl border border-[#e6e9ed]" style={{ height: h }} />;
}

// Cómo se ve dentro de BrightPro: ventana, barra de arriba o tarjeta en la esquina
function AppPreview({ n, phone, place, more, ok, video }: { n: Notice; phone: boolean; place: Place; more: string; ok: string; video: string }) {
  const look = lookOf(n);
  const pic = (h: string, size: number) => <div className={`flex items-center justify-center overflow-hidden ${h}`} style={{ background: look.bg, color: look.ink }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {n.image_url ? <img src={n.image_url} alt="" className="h-full w-full object-cover" /> : <Icon d={look.icon} size={size} />}</div>;
  const button = (text: string) => <span className="whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-bold" style={{ background: look.accent, color: look.accentInk, boxShadow: look.accent === "#ffffff" ? "inset 0 0 0 1px #dfe4e9" : undefined }}>{text}</span>;
  return (
    <div className={`relative mx-auto overflow-hidden bg-[#f3f5f7] ${phone ? "h-[580px] w-[300px] rounded-[34px] border-[8px] border-[#0b1f3a]" : "h-[480px] rounded-xl border border-[#e6e9ed]"}`}>
      <div className="flex h-11 items-center gap-3 border-b border-[#e6e9ed] bg-white px-3.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-brightpro.png" alt="BrightPro" className="h-5 w-auto" /><span className="ml-auto h-6 w-6 rounded-full bg-[#eef1f4]" />
      </div>
      {place === "top" && (
        <div className={phone ? "" : "px-3 pt-3"}><div className={`flex items-center gap-2.5 px-3 ${phone ? "h-14" : "min-h-[50px] rounded-xl py-2"}`} style={{ background: look.bg, color: look.ink }}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: look.chip }}><Icon d={look.icon} size={16} /></span>
          <span className="min-w-0 flex-1"><b className="block truncate text-[13px]">{n.title}</b><span className="block truncate text-[12px]" style={{ color: look.sub }}>{n.countdown && n.expires_at ? <Clock until={n.expires_at} look={look} /> : n.body}</span></span>
          {button(n.cta_label || more)}<span className="opacity-70">✕</span></div></div>
      )}
      <div className="flex gap-3 p-3.5">{!phone && <div className="w-24 shrink-0 space-y-2">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-4 rounded bg-[#e6eaee]" />)}</div>}
        <div className="flex-1 space-y-2.5"><div className="h-4 w-1/3 rounded bg-[#dfe4e8]" /><div className="grid grid-cols-2 gap-2.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 rounded-xl bg-white" />)}</div><div className="h-32 rounded-xl bg-white" /></div></div>
      {place === "corner" && (
        <div className={`absolute bottom-3 overflow-hidden rounded-2xl border border-[#e6e9ed] bg-white shadow-[0_16px_40px_rgba(11,31,58,0.18)] ${phone ? "inset-x-3" : "right-3 w-[270px]"}`}>{pic("h-[92px]", 30)}
          <div className="p-3.5"><b className="block text-[14px] text-[#0b1f3a]">{n.title}</b><p className="mt-1 line-clamp-3 whitespace-pre-line text-[12.5px] text-[#475569]">{n.body}</p>{n.countdown && n.expires_at && <div className="mt-2.5 text-[#0b1f3a]"><Clock until={n.expires_at} look={{ ...look, chip: "#f1f4f6" }} boxes /></div>}<div className="mt-3">{button(n.cta_label || more)}</div></div></div>
      )}
      {place === "popup" && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b1f3a]/70 p-4"><div className="flex max-h-full w-full max-w-[340px] flex-col overflow-hidden rounded-2xl bg-white">{pic(n.image_url ? "h-[130px] shrink-0" : "h-[92px] shrink-0", 36)}
          <div className="min-h-0 overflow-hidden p-4"><b className="block text-[16px] leading-snug text-[#0b1f3a]">{n.title}</b><p className="mt-1.5 line-clamp-[8] whitespace-pre-line text-[12.5px] leading-relaxed text-[#475569]">{n.body}</p>{n.countdown && n.expires_at && <div className="mt-2.5 text-[#0b1f3a]"><Clock until={n.expires_at} look={{ ...look, chip: "#f1f4f6" }} boxes /></div>}
            <div className="mt-3.5 flex flex-wrap gap-2">{n.cta_url && button(n.cta_label || more)}{n.video_url && <span className="rounded-lg border border-[#dfe4e9] px-3 py-1.5 text-[12.5px] font-bold text-[#0b1f3a]">{video}</span>}<span className="rounded-lg border border-[#dfe4e9] px-3 py-1.5 text-[12.5px] font-semibold text-[#0b1f3a]">{ok}</span></div></div></div></div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import SearchSelect from "@/components/ui/SearchSelect";
import DatePicker from "@/components/ui/DatePicker";
import AdminIcon from "@/components/admin/AdminIcon";

import { KIND_STYLE, NoticeKind as Kind } from "@/lib/notice-kinds";

type Place = "top" | "corner" | "popup";
const DAYS = ["7", "15", "20", "30", "date"];
const fld = "h-[42px] w-full rounded-[10px] border border-[#dfe4e9] bg-white px-3 text-[14px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";

function useCountdown(until: Date | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);
  if (!until) return null;
  const ms = Math.max(0, until.getTime() - now);
  return { d: Math.floor(ms / 86400000), h: Math.floor((ms % 86400000) / 3600000), m: Math.floor((ms % 3600000) / 60000) };
}

// Paso 6.27 · Mensajes y anuncios: aviso, "coming soon" con contador, oferta o novedad con video
export default function MessageForm({ companies, counts }: { companies: { id: string; name: string }[]; counts: Record<string, number> }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("notice");
  const [to, setTo] = useState("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [app, setApp] = useState(true);
  const [mail, setMail] = useState(false);
  const [place, setPlace] = useState<Place>("top");
  const [days, setDays] = useState("15");
  const [until, setUntil] = useState("");
  const [countdown, setCountdown] = useState(false);
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [video, setVideo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function pickKind(k: Kind) {
    setKind(k);
    setCountdown(k === "soon" || k === "offer");
    setPlace(k === "notice" ? "top" : k === "update" ? "popup" : "corner");
  }
  const end = days === "date" ? (until ? new Date(`${until}T23:59:00-06:00`) : null) : new Date(Date.now() + Number(days) * 86400000);
  const cd = useCountdown(countdown ? end : null);
  const st = KIND_STYLE[kind];
  const badge = t(`x.kindBadge.${kind}`);
  const nTo = /^[0-9a-f-]{36}$/i.test(to) ? 1 : counts[to] ?? 0;

  async function send() {
    if (!title.trim() || !body.trim()) { setMsg({ ok: false, text: t("fillMessage") }); return; }
    if (!app && !mail) { setMsg({ ok: false, text: t("pickChannel") }); return; }
    if (days === "date" && !until) { setMsg({ ok: false, text: t("x.pickDate") }); return; }
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/notice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      company: to, title, body, via_app: app, via_email: mail, kind, placement: place, countdown,
      days: days === "date" ? 0 : Number(days), until: days === "date" ? until : "", cta_label: ctaLabel, cta_url: ctaUrl, video_url: video,
    }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) { setMsg({ ok: true, text: j.message || t("saved") }); setTitle(""); setBody(""); setCtaLabel(""); setCtaUrl(""); setVideo(""); router.refresh(); }
    else setMsg({ ok: false, text: j.error || t("error") });
  }
  const opt = (on: boolean) => `rounded-[12px] border-[1.5px] p-3 text-left transition-colors ${on ? "border-[#0f766e] bg-[#eef7f5]" : "border-[#e1e5ea] bg-white hover:border-[#cfd6dd]"}`;
  const seg = (on: boolean) => `flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] font-semibold transition-colors ${on ? "bg-white text-[#0f766e] shadow-[0_1px_2px_rgba(11,31,58,0.1)]" : "text-[#5b6675] hover:text-[#0b1f3a]"}`;
  const pill = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${on ? "border-[#c7e6de] bg-[#e2f3ef] text-[#0f766e]" : "border-[#e1e5ea] bg-white text-[#334155] hover:border-[#cfd6dd]"}`;
  const shownTitle = title || t("x.previewTitle");
  const shownBody = body || t("x.previewBody");
  const cta = ctaUrl ? (ctaLabel || t("x.learnMore")) : null;
  const Count = () => cd ? <span className="font-extrabold tabular-nums" style={{ color: st.ink }}>{cd.d}d : {String(cd.h).padStart(2, "0")}h : {String(cd.m).padStart(2, "0")}m</span> : null;

  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <section className="min-w-0 flex-1 space-y-5 rounded-[14px] border border-[#e6e9ed] bg-white p-5 sm:p-6">
        <h2 className="text-[15px] font-bold">{t("newMessage")}</h2>
        <div>
          <p className="mb-2 text-[12.5px] font-bold">{t("x.whatKind")}</p>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {(Object.keys(KIND_STYLE) as Kind[]).map((k) => (
              <button key={k} type="button" onClick={() => pickKind(k)} className={opt(kind === k)}>
                <span className="mb-2 flex h-[30px] w-[30px] items-center justify-center rounded-[9px]" style={{ background: KIND_STYLE[k].tint, color: KIND_STYLE[k].ink }}><AdminIcon name={KIND_STYLE[k].icon} size={16} /></span>
                <b className="block text-[13px]">{t(`x.kind.${k}`)}</b><span className="text-[11.5px] leading-snug text-[#5b6675]">{t(`x.kindHint.${k}`)}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-bold">{t("sendTo")}</p>
          <SearchSelect value={to} onChange={setTo} ariaLabel={t("sendTo")}
            options={[
              ...(["all", "trial", "paying", "lifetime", "quiet"] as const).map((g) => ({ value: g, label: t(`x.to.${g}`), hint: String(counts[g] ?? 0), group: t("x.groups") })),
              ...companies.map((c) => ({ value: c.id, label: c.name, group: t("oneCompany") })),
            ]} />
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-bold">{t("x.howArrive")}</p>
          <div className="grid grid-cols-3 gap-2.5">
            {([["app", true, false], ["email", false, true], ["both", true, true]] as const).map(([k, a, m]) => (
              <button key={k} type="button" onClick={() => { setApp(a); setMail(m); }} className={opt(app === a && mail === m)}>
                <b className="block text-[13px]">{t(`x.ch.${k}`)}</b><span className="text-[11.5px] leading-snug text-[#5b6675]">{t(`x.chHint.${k}`)}</span>
              </button>
            ))}
          </div>
        </div>

        {app && (
          <div className="flex flex-wrap gap-4">
            <div className="min-w-[230px] flex-1">
              <p className="mb-2 text-[12.5px] font-bold">{t("x.whereShows")}</p>
              <div className="flex gap-[3px] rounded-[10px] bg-[#f1f3f5] p-[3px]">
                {(["top", "corner", "popup"] as Place[]).map((p) => <button key={p} type="button" onClick={() => setPlace(p)} className={seg(place === p)}>{t(`x.place.${p}`)}</button>)}
              </div>
            </div>
            <div className="min-w-[260px] flex-1">
              <p className="mb-2 text-[12.5px] font-bold">{t("x.showFor")}</p>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={pill(days === d)}>{d === "date" ? t("x.customDate") : t("nDays", { n: Number(d) })}</button>)}
              </div>
              {days === "date" && <div className="mt-2 max-w-[220px]"><DatePicker value={until} onChange={setUntil} minDate={new Date().toISOString().slice(0, 10)} /></div>}
            </div>
          </div>
        )}

        <label className="block text-[12.5px] font-bold">{t("msgTitle")}<input className={`${fld} mt-1.5`} value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} placeholder={t(`x.titlePh.${kind}`)} /></label>
        <label className="block text-[12.5px] font-bold">{t("msgBody")}<textarea rows={4} className={`${fld} mt-1.5 h-auto py-2.5`} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("x.bodyPh")} /></label>

        <div className="flex flex-wrap items-center gap-2.5">
          {app && (
            <button type="button" onClick={() => setCountdown(!countdown)} className="flex items-center gap-2.5 rounded-[10px] border border-[#e1e5ea] bg-white px-3 py-2 text-[13px] font-semibold">
              <span className={`relative h-5 w-9 rounded-full transition-colors ${countdown ? "bg-[#0f766e]" : "bg-[#cbd2da]"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${countdown ? "left-[18px]" : "left-0.5"}`} /></span>
              {t("x.countdown")}
            </button>
          )}
          <input className={`${fld} w-40 flex-none`} value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder={t("x.btnText")} aria-label={t("x.btnText")} maxLength={40} />
          <input className={`${fld} min-w-[200px] flex-1`} value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder={t("x.btnLink")} aria-label={t("x.btnLink")} />
        </div>
        <input className={fld} value={video} onChange={(e) => setVideo(e.target.value)} placeholder={t("x.videoPh")} aria-label={t("x.videoPh")} />

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#eef1f4] pt-4">
          {msg && <span className={`mr-auto text-[13.5px] font-semibold ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.text}</span>}
          <button type="button" onClick={send} disabled={busy} className="inline-flex items-center gap-2 whitespace-nowrap rounded-[10px] bg-[#0f766e] px-5 py-2.5 text-[13.5px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#0c5f59] disabled:opacity-50">
            <AdminIcon name="send" size={15} />{t("x.sendToN", { n: nTo })}
          </button>
        </div>
      </section>

      <aside className="w-full space-y-4 xl:sticky xl:top-20 xl:w-[400px]">
        <div className="rounded-[14px] border border-[#e6e9ed] bg-white p-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#5b6675]">{t("x.previewApp")}</p>
          <div className="relative h-[270px] overflow-hidden rounded-xl border border-[#e6e9ed] bg-[#f3f5f7]">
            {app && place === "top" && (
              <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-[12px]" style={{ background: st.tint, borderColor: st.line }}>
                <b style={{ color: st.ink }}>{badge}</b><span className="min-w-0 flex-1 truncate">{shownTitle}</span><Count />
                {cta && <b style={{ color: st.ink }}>{cta} →</b>}<span className="text-[#5b6675]">✕</span>
              </div>
            )}
            <div className="space-y-2 p-3.5"><div className="h-2.5 w-2/5 rounded bg-[#e2e6ea]" /><div className="h-11 rounded-lg bg-white" /><div className="h-11 rounded-lg bg-white" /><div className="h-11 rounded-lg bg-white" /></div>
            {app && place === "corner" && (
              <div className="absolute bottom-3 right-3 w-[230px] overflow-hidden rounded-xl border bg-white shadow-[0_12px_28px_rgba(11,31,58,0.14)]" style={{ borderColor: st.line }}>
                <div className="relative flex h-[70px] items-center justify-center" style={{ background: st.tint }}>
                  <span className="absolute left-2.5 top-2 text-[10px] font-extrabold tracking-[0.08em]" style={{ color: st.ink }}>{badge}</span>
                  {video ? <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white shadow" style={{ color: st.ink }}><AdminIcon name="play" size={14} /></span> : <AdminIcon name={st.icon} size={26} className="opacity-70" />}
                </div>
                <div className="p-3 text-[12px] leading-snug"><b>{shownTitle}</b>
                  {cd && <div className="mt-2 flex gap-1.5">{[`${cd.d}d`, `${String(cd.h).padStart(2, "0")}h`, `${String(cd.m).padStart(2, "0")}m`].map((x) => <span key={x} className="rounded-md bg-[#f3f5f7] px-1.5 py-1 font-extrabold">{x}</span>)}</div>}
                  {cta && <p className="mt-2 font-bold" style={{ color: st.ink }}>{cta} →</p>}
                </div>
              </div>
            )}
            {app && place === "popup" && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0b1f3a]/25">
                <div className="w-[250px] overflow-hidden rounded-[14px] bg-white shadow-[0_16px_40px_rgba(11,31,58,0.2)]">
                  <div className="flex h-[80px] items-center justify-center" style={{ background: st.tint, color: st.ink }}>{video ? <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white shadow"><AdminIcon name="play" size={16} /></span> : <AdminIcon name={st.icon} size={28} />}</div>
                  <div className="p-3 text-[12px]"><b className="text-[10px] tracking-[0.08em]" style={{ color: st.ink }}>{badge}</b><p className="mb-1 mt-0.5 font-bold">{shownTitle}</p>
                    <p className="line-clamp-2 text-[#5b6675]">{shownBody}</p>
                    {cd && <p className="mt-1.5 text-[12px]"><Count /></p>}
                    <span className="mt-2 inline-block rounded-lg bg-[#0f766e] px-2.5 py-1.5 font-bold text-white">{cta ?? t("x.gotIt")}</span></div>
                </div>
              </div>
            )}
            {!app && <p className="absolute inset-x-0 bottom-3 text-center text-[12px] text-[#5b6675]">{t("x.onlyEmail")}</p>}
          </div>
          {mail && <>
            <p className="mb-2.5 mt-4 text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#5b6675]">{t("x.previewEmail")}</p>
            <div className="overflow-hidden rounded-[10px] border border-[#e6e9ed] text-[12.5px]">
              <div className="bg-[#f6f7f9] px-3 py-2 text-[#5b6675]">BrightPro · {t("x.toOwners")}</div>
              <div className="p-3 leading-relaxed"><b>{shownTitle}</b><p className="line-clamp-3 whitespace-pre-line">{shownBody}</p>{cta && <span className="mt-2 inline-block rounded-md bg-[#0f766e] px-2.5 py-1 text-[11.5px] font-bold text-white">{cta}</span>}</div>
            </div>
          </>}
        </div>
      </aside>
    </div>
  );
}

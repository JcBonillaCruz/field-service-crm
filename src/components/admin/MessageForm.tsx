"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import SearchSelect from "@/components/ui/SearchSelect";
import DatePicker from "@/components/ui/DatePicker";
import AdminIcon from "@/components/admin/AdminIcon";

import { ACCENT_SWATCHES, BG_SWATCHES, KIND_ICON, KIND_STYLE, NOTICE_ICONS, NoticeKind as Kind, TEXT_SWATCHES } from "@/lib/notice-kinds";
import { Clock, Icon, Notice, lookOf } from "@/components/billing/NoticeBar";

type Place = "top" | "corner" | "popup";
const DAYS = ["7", "15", "20", "30", "date"];
const fld = "h-[42px] w-full rounded-[10px] border border-[#dfe4e9] bg-white px-3 text-[14px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";

// Paso 6.27 · Mensajes y anuncios: aviso, "coming soon" con contador, oferta o novedad con video
// Paso 10.4b: elegir varias empresas (en la beta también las de prueba), colores, ícono, imagen, "sale cada día" y vista previa computadora/celular
export default function MessageForm({ companies, counts, beta = false }: { companies: { id: string; name: string; demo?: boolean }[]; counts: Record<string, number>; beta?: boolean }) {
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
  const [picked, setPicked] = useState<string[]>([]);
  const [bg, setBg] = useState("");
  const [fg, setFg] = useState("");
  const [accent, setAccent] = useState("");
  const [icon, setIcon] = useState("");
  const [image, setImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [daily, setDaily] = useState(false);
  const [device, setDevice] = useState<"desk" | "phone">("desk");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function pickKind(k: Kind) {
    setKind(k);
    setCountdown(k === "soon" || k === "offer");
    setPlace(k === "notice" ? "top" : k === "update" ? "popup" : "corner");
  }
  const end = days === "date" ? (until ? new Date(`${until}T23:59:00-06:00`) : null) : new Date(Date.now() + Number(days) * 86400000);
  const nTo = to === "pick" ? picked.length : /^[0-9a-f-]{36}$/i.test(to) ? 1 : counts[to] ?? 0;

  async function upload(f: File) {
    setUploading(true); setMsg(null);
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch("/api/admin/notice/image", { method: "POST", body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setUploading(false);
    if (r?.ok && j.url) setImage(j.url); else setMsg({ ok: false, text: j.error || t("error") });
  }

  async function send() {
    if (!title.trim() || !body.trim()) { setMsg({ ok: false, text: t("fillMessage") }); return; }
    if (!app && !mail) { setMsg({ ok: false, text: t("pickChannel") }); return; }
    if (days === "date" && !until) { setMsg({ ok: false, text: t("x.pickDate") }); return; }
    if (to === "pick" && !picked.length) { setMsg({ ok: false, text: t("x.pickSome") }); return; }
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/notice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      company: to, companies: to === "pick" ? picked : undefined, title, body,
      bg_color: bg || null, text_color: fg || null, accent_color: accent || null, icon: icon || null, image_url: image || null, repeat_daily: daily, via_app: app, via_email: mail, kind, placement: place, countdown,
      days: days === "date" ? 0 : Number(days), until: days === "date" ? until : "", cta_label: ctaLabel, cta_url: ctaUrl, video_url: video,
    }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) { setMsg({ ok: true, text: j.message || t("saved") }); setTitle(""); setBody(""); setCtaLabel(""); setCtaUrl(""); setVideo(""); setImage(""); setPicked([]); router.refresh(); }
    else setMsg({ ok: false, text: j.error || t("error") });
  }
  const opt = (on: boolean) => `rounded-[12px] border-[1.5px] p-3 text-left transition-colors ${on ? "border-[#0f766e] bg-[#eef7f5]" : "border-[#e1e5ea] bg-white hover:border-[#cfd6dd]"}`;
  const seg = (on: boolean) => `flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] font-semibold transition-colors ${on ? "bg-white text-[#0f766e] shadow-[0_1px_2px_rgba(11,31,58,0.1)]" : "text-[#5b6675] hover:text-[#0b1f3a]"}`;
  const pill = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${on ? "border-[#c7e6de] bg-[#e2f3ef] text-[#0f766e]" : "border-[#e1e5ea] bg-white text-[#334155] hover:border-[#cfd6dd]"}`;
  const shownTitle = title || t("x.previewTitle");
  const shownBody = body || t("x.previewBody");
  const cta = ctaUrl ? (ctaLabel || t("x.learnMore")) : null;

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
              { value: "pick", label: t("x.pickCompanies"), hint: picked.length ? String(picked.length) : "", group: t("x.groups") },
              ...companies.map((c) => ({ value: c.id, label: c.demo ? `${c.name} · ${t("x.testCo")}` : c.name, group: t("oneCompany") })),
            ]} />
          {to === "pick" && (
            <div className="mt-2 rounded-[12px] border border-[#e1e5ea] p-2.5">
              <div className="mb-1.5 flex items-center justify-between px-1 text-[12px]">
                <span className="font-semibold text-[#5b6675]">{t("x.pickedN", { n: picked.length })}</span>
                <span className="flex gap-3 font-bold text-[#0f766e]">
                  <button type="button" onClick={() => setPicked(companies.map((c) => c.id))}>{t("x.selectAll")}</button>
                  <button type="button" onClick={() => setPicked([])}>{t("x.selectNone")}</button>
                </span>
              </div>
              <div className="grid max-h-[220px] grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2">
                {companies.map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-[13px] hover:bg-[#f7faf9]">
                    <input type="checkbox" className="h-4 w-4 accent-[#0f766e]" checked={picked.includes(c.id)}
                      onChange={(e) => setPicked((p) => e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id))} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    {c.demo && <span className="rounded-full bg-[#f3eefc] px-2 py-0.5 text-[10.5px] font-bold text-[#6d4bb8]">{t("x.testCo")}</span>}
                  </label>
                ))}
              </div>
            </div>
          )}
          {beta && <p className="mt-1.5 text-[12px] text-[#5b6675]">{t("x.betaIncludesTest")}</p>}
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

        {app && (
          <div className="space-y-4 rounded-[12px] border border-[#eef1f4] bg-[#fafbfc] p-4">
            <p className="text-[12.5px] font-bold">{t("x.lookTitle")}</p>
            <div className="grid gap-4 sm:grid-cols-3">
              {([[t("x.bgColor"), BG_SWATCHES, bg, setBg], [t("x.textColor"), TEXT_SWATCHES, fg, setFg], [t("x.btnColor"), ACCENT_SWATCHES, accent, setAccent]] as const).map(([label, list, val, set]) => (
                <div key={label}>
                  <p className="mb-1.5 text-[12px] font-semibold text-[#334155]">{label}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {list.map((c) => <button key={c} type="button" aria-label={`${label} ${c}`} onClick={() => set(val === c ? "" : c)}
                      className={`h-7 w-7 rounded-lg border ${val === c ? "ring-2 ring-[#14a39a] ring-offset-1" : "border-[#cfd6dc]"}`} style={{ background: c }} />)}
                    <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-lg border border-dashed border-[#9aa6b2]" title={t("x.anyColor")}>
                      <span className="flex h-full w-full items-center justify-center text-[14px] text-[#5b6675]">+</span>
                      <input type="color" aria-label={`${label} · ${t("x.anyColor")}`} value={val || "#0f766e"} onChange={(e) => set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <p className="mb-1.5 text-[12px] font-semibold text-[#334155]">{t("x.icon")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(NOTICE_ICONS).map((k) => (
                    <button key={k} type="button" aria-label={k} onClick={() => setIcon(icon === k ? "" : k)}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border bg-white ${(icon || KIND_ICON[kind]) === k ? "border-[#14a39a] ring-2 ring-[#14a39a]/30" : "border-[#dfe4e9]"}`}>
                      <Icon d={NOTICE_ICONS[k]} size={17} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="min-w-[200px] flex-1">
                <p className="mb-1.5 text-[12px] font-semibold text-[#334155]">{t("x.image")}</p>
                <div className="flex items-center gap-2">
                  {image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <><img src={image} alt="" className="h-9 w-14 rounded-md object-cover" /><button type="button" onClick={() => setImage("")} className="text-[12.5px] font-bold text-red-600">{t("x.removeImage")}</button></>
                    : <label className="flex h-9 cursor-pointer items-center rounded-lg border border-dashed border-[#9aa6b2] bg-white px-3 text-[12.5px] font-bold text-[#334155]">
                        {uploading ? t("x.uploading") : t("x.uploadImage")}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
                      </label>}
                </div>
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-[#334155]">{t("x.onClose")}</p>
              <div className="flex max-w-[360px] gap-[3px] rounded-[10px] bg-[#eef1f4] p-[3px]">
                <button type="button" onClick={() => setDaily(false)} className={seg(!daily)}>{t("x.onceOnly")}</button>
                <button type="button" onClick={() => setDaily(true)} className={seg(daily)}>{t("x.everyDay")}</button>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#eef1f4] pt-4">
          {msg && <span className={`mr-auto text-[13.5px] font-semibold ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.text}</span>}
          <button type="button" onClick={send} disabled={busy} className="inline-flex items-center gap-2 whitespace-nowrap rounded-[10px] bg-[#0f766e] px-5 py-2.5 text-[13.5px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#0c5f59] disabled:opacity-50">
            <AdminIcon name="send" size={15} />{t("x.sendToN", { n: nTo })}
          </button>
        </div>
      </section>

      <aside className="w-full space-y-4 xl:sticky xl:top-20 xl:w-[440px]">
        <div className="rounded-[14px] border border-[#e6e9ed] bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#5b6675]">{t("x.previewApp")}</p>
            <div className="flex gap-[3px] rounded-[10px] bg-[#f1f3f5] p-[3px]">
              <button type="button" onClick={() => setDevice("desk")} className={seg(device === "desk")}>{t("x.desktop")}</button>
              <button type="button" onClick={() => setDevice("phone")} className={seg(device === "phone")}>{t("x.phone")}</button>
            </div>
          </div>
          {(() => {
            const n: Notice = { id: "preview", title: shownTitle, body: shownBody, tone: "info", kind, placement: place, countdown: countdown && Boolean(end),
              cta_label: ctaLabel || null, cta_url: ctaUrl || null, expires_at: end ? end.toISOString() : null,
              bg_color: bg || null, text_color: fg || null, accent_color: accent || null, icon: icon || null, image_url: image || null };
            const look = lookOf(n);
            const phone = device === "phone";
            const strip = (
              <div className={`flex items-center gap-2.5 ${phone ? "h-14 px-3" : "rounded-lg px-3 py-2.5"}`} style={{ background: look.bg, color: look.ink }}>
                <span className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-lg" style={{ background: look.chip }}><Icon d={look.icon} size={15} /></span>
                {phone ? (
                  <span className="min-w-0 flex-1"><b className="block truncate text-[12.5px]">{shownTitle}</b>
                    {n.countdown && n.expires_at ? <span className="block text-[11.5px]"><Clock until={n.expires_at} look={look} /></span> : <span className="block truncate text-[11.5px]" style={{ color: look.sub }}>{shownBody}</span>}</span>
                ) : (
                  <span className="flex min-w-0 flex-1 items-center gap-2"><b className="whitespace-nowrap text-[12.5px]">{shownTitle}</b>
                    <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: look.sub }}>{shownBody}</span>
                    {n.countdown && n.expires_at && <span className="text-[11.5px]"><Clock until={n.expires_at} look={look} /></span>}</span>
                )}
                <span className="whitespace-nowrap rounded-md px-2.5 py-1 text-[11.5px] font-extrabold" style={{ background: look.accent, color: look.accentInk }}>{phone ? t("x.see") : (ctaLabel || t("x.seeMore"))}</span>
                <span className="opacity-70">✕</span>
              </div>
            );
            const card = (
              <div className="w-[240px] overflow-hidden rounded-xl border border-[#e6e9ed] bg-white shadow-[0_12px_28px_rgba(11,31,58,0.14)]">
                <div className="flex h-[80px] items-center justify-center" style={{ background: look.bg, color: look.ink }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {image ? <img src={image} alt="" className="h-full w-full object-cover" /> : <Icon d={look.icon} size={28} />}
                </div>
                <div className="p-3 text-[12px]"><b className="block text-[13px]">{shownTitle}</b><p className="mt-1 line-clamp-2 text-[#5b6675]">{shownBody}</p>
                  {n.countdown && n.expires_at && <div className="mt-2 text-[#0b1f3a]"><Clock until={n.expires_at} look={{ ...look, chip: "#f1f4f6" }} boxes /></div>}
                  <span className="mt-2 inline-block rounded-md px-2.5 py-1 font-bold" style={{ background: look.accent, color: look.accentInk }}>{ctaLabel || t("x.seeMore")}</span></div>
              </div>
            );
            return (
              <div className={`relative mx-auto overflow-hidden bg-[#f3f5f7] ${phone ? "h-[520px] w-[290px] rounded-[30px] border-[8px] border-[#0b1f3a]" : "h-[300px] rounded-xl border border-[#e6e9ed]"}`}>
                <div className="flex h-10 items-center gap-2 bg-[#e9f7f4] px-3"><span className="h-5 w-5 rounded-md bg-[#0f766e]" /><b className="text-[12px]">BrightPro</b></div>
                {app && place === "top" && <div className={phone ? "" : "p-2"}>{strip}</div>}
                <div className="space-y-2 p-3"><div className="h-2.5 w-2/5 rounded bg-[#e2e6ea]" /><div className="h-11 rounded-lg bg-white" /><div className="h-11 rounded-lg bg-white" /><div className="h-11 rounded-lg bg-white" /></div>
                {app && place === "corner" && <div className={`absolute ${phone ? "bottom-3 left-1/2 -translate-x-1/2" : "bottom-3 right-3"}`}>{card}</div>}
                {app && place === "popup" && <div className="absolute inset-0 flex items-center justify-center bg-[#0b1f3a]/60 p-3">{card}</div>}
                {!app && <p className="absolute inset-x-0 bottom-3 text-center text-[12px] text-[#5b6675]">{t("x.onlyEmail")}</p>}
              </div>
            );
          })()}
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

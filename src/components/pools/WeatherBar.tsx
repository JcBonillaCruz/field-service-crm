"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { Alert, RAIN_PCT, Sky, Wx } from "@/lib/weather";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import { inputClass } from "@/components/customers/ui";
import { pBtn, pCard, pPri } from "@/components/pools/PoolBits";

// =====================================================================
// Paso M.3c · El tiempo, siempre a la vista: ahora (lo que mide la estación), próximas horas y alertas.
// Se vuelve a pedir solo cada 5 minutos y al regresar a la pantalla. La pantalla nunca lo espera.
// =====================================================================
type State = { weather: Wx | null; why: "place" | "down" | null; loading: boolean };
let memo: { co: string; at: number; s: State } | null = null; // para no volver a empezar al cambiar de día
export function useWeather(companyId: string) {
  const [s, setS] = useState<State>({ weather: null, why: null, loading: true });
  const off = useRef(false);
  const load = useCallback(async (force = false) => {
    if (!force && memo?.co === companyId && Date.now() - memo.at < 4 * 60000) return setS(memo.s);
    const r = await fetch("/api/jobs/pool-routes", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null) as { weather: Wx | null; why: "place" | "down" | null } | null;
    if (off.current) return;
    // Si un intento falla, se queda lo último que se supo (con su hora) y se reintenta en un minuto
    const last = memo?.co === companyId ? memo.s.weather : null;
    const next: State = { weather: r?.weather ?? (r?.why === "place" ? null : last), why: r ? r.why : "down", loading: false };
    memo = { co: companyId, at: r?.weather ? Date.now() : Date.now() - 4 * 60000, s: next };
    setS(next);
  }, [companyId]);
  useEffect(() => {
    off.current = false; load();
    const tick = () => { if (document.visibilityState === "visible") load(); };
    const iv = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => { off.current = true; clearInterval(iv); document.removeEventListener("visibilitychange", tick); };
  }, [load]);
  return { ...s, reload: () => load(true) };
}

const CLOUD = "M13 32a7.5 7.5 0 0 1 1-14.900A11 11 0 0 1 35 19.5 6.5 6.5 0 0 1 34 32z";
export function SkyArt({ sky, night = false, size = 30, label }: { sky: Sky; night?: boolean; size?: number; label?: string }) {
  const sun = night ? <path d="M30 27A12 12 0 1 1 21 9.5 9.5 9.5 0 0 0 30 27z" fill="#8ba3c7" /> : <><circle cx="24" cy="24" r="8" fill="#f5a524" /><path d="M24 7v5M24 36v5M7 24h5M36 24h5M12 12l3.5 3.500M32.5 32.500L36 36M12 36l3.5-3.500M32.5 15.500L36 12" stroke="#f5a524" strokeWidth="2.6" strokeLinecap="round" /></>;
  const wet = sky === "rain" || sky === "storm" || sky === "snow";
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {sky === "clear" && sun}
      {sky === "partly" && <><g transform="translate(9 -4) scale(.8)">{sun}</g><path d={CLOUD} transform="translate(-1 6)" fill="#b4c3d4" /></>}
      {sky === "cloudy" && <><path d={CLOUD} transform="translate(12 -1) scale(.75)" fill="#cfd9e4" /><path d={CLOUD} transform="translate(-1 6)" fill="#9fb3c8" /></>}
      {sky === "fog" && <path d="M8 16h26M14 23h28M7 30h30M14 37h20" stroke="#9fb3c8" strokeWidth="3.2" strokeLinecap="round" fill="none" />}
      {wet && <path d={CLOUD} transform="translate(0 -3)" fill={sky === "storm" ? "#7d90a8" : "#9fb3c8"} />}
      {sky === "rain" && <path d="M16 34l-2.5 7M25 34l-2.5 7M34 34l-2.5 7" stroke="#2f7fd6" strokeWidth="3" strokeLinecap="round" />}
      {sky === "storm" && <><path d="M26 29l-7 9h6l-2 7 8-10h-6l3-6z" fill="#f5a524" /><path d="M13 34l-2 6M37 34l-2 6" stroke="#2f7fd6" strokeWidth="3" strokeLinecap="round" /></>}
      {sky === "snow" && <g fill="#5b9bd8"><circle cx="15" cy="37" r="2.3" /><circle cx="24" cy="41" r="2.3" /><circle cx="33" cy="37" r="2.3" /></g>}
    </svg>
  );
}
const KIND: [RegExp, string][] = [[/severe thunderstorm warning/i, "tstormWarn"], [/severe thunderstorm/i, "tstormWatch"], [/tornado warning/i, "tornadoWarn"], [/tornado/i, "tornadoWatch"], [/flash flood warning/i, "flashWarn"], [/flood/i, "flood"], [/heat/i, "heat"], [/freeze|frost|cold/i, "freeze"], [/winter|ice storm|blizzard|snow/i, "winter"], [/wind/i, "wind"]];

export default function WeatherBar({ wx, tz }: { wx: ReturnType<typeof useWeather>; tz: string }) {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  const [place, setPlace] = useState(false);
  const { weather: w, why, loading } = wx, n = w?.now ?? null;
  const time = (iso: string) => new Date(iso).toLocaleTimeString(tag, { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const when = (iso: string) => { const d = new Date(iso), k = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: tz }); return k(d) === k(new Date()) ? time(iso) : d.toLocaleString(tag, { timeZone: tz, weekday: "short", hour: "numeric" }); };
  const hour = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toLocaleTimeString(tag, { timeZone: "UTC", hour: "numeric" });
  const nameOf = (a: Alert) => { const k = KIND.find(([re]) => re.test(a.event))?.[1]; return k ? t(`alert.${k}` as never) : a.event; };
  const day = w ? w.days[new Date().toLocaleDateString("en-CA", { timeZone: tz })] : undefined;
  const wetNow = n && ["rain", "storm", "snow"].includes(n.sky), next = w?.next.find((x) => x.pct >= RAIN_PCT);
  const rain = !w?.next.length ? "" : wetNow && n!.sky !== "snow" ? t("wxRaining") : next ? t("wxRainNext", { h: hour(next.h) }) : t("wxDry", { n: w.next.length });
  return (
    <section aria-label={t("wxNow", { city: w?.city || t("wxHere") })} className={`${pCard} mb-3 !p-0`}>
      {w?.alerts.map((a) => <p key={a.event} role="alert" className={`flex items-center gap-2 px-4 py-2.5 text-[14.5px] font-semibold text-white first:rounded-t-2xl ${a.severe ? "bg-[#b4123c]" : "bg-[#a34a10]"}`}><SkyArt sky="storm" size={24} />{a.ends ? t("wxUntil", { what: nameOf(a), time: when(a.ends) }) : nameOf(a)}</p>)}
      {!w ? <div className="flex min-h-[84px] flex-wrap items-center gap-3 px-4 py-3"><SkyArt sky="partly" size={44} /><p className="min-w-[180px] flex-1 text-[14.5px] text-slate-700">{loading ? t("wxLoading") : why === "place" ? t("wxPlace") : t("wxDown")}</p>
          {!loading && <button type="button" onClick={() => setPlace(true)} className={pBtn}>{t("wxAddr")}</button>}</div>
        : <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:gap-6">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 sm:flex-nowrap">
            {n && <SkyArt sky={n.sky} night={n.night} size={52} />}
            {n && <b className="text-[34px] font-bold leading-none text-[#0b1f3a]">{n.f}°</b>}
            <div className="w-full min-w-0 sm:w-auto"><p className="text-[14.5px] text-[#0b1f3a]"><b className="font-semibold">{n ? t(`sky.${n.sky}`) : ""}</b>{rain ? <span className={wetNow || next ? "font-semibold text-[#1d5fa8]" : ""}>{n ? " · " : ""}{rain}</span> : null}</p>
              <p className="text-[13px] text-slate-600">{[t("wxNow", { city: w.city || t("wxHere") }), day?.hi != null && day.lo != null ? t("wxToday", { hi: day.hi, lo: day.lo }) : "", day?.pct != null ? t("wxRainToday", { pct: day.pct }) : ""].filter(Boolean).join(" · ")}</p>
              <p className="text-[12.5px] text-slate-500">{n ? (n.measured ? t("wxMeasured", { time: time(n.at) }) : t("wxGuess")) : ""} · {t(`wxFrom.${w.src}`)} · <button type="button" onClick={() => setPlace(true)} className="py-1 font-semibold text-[#0f766e] hover:underline">{t("wxChange")}</button></p></div>
          </div>
          {w.next.length > 0 && <ul data-noswipe className="flex min-w-0 flex-1 justify-between gap-1 overflow-x-auto border-t border-slate-100 pt-2 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">{w.next.map((x) => <li key={x.h} className="flex min-w-[46px] flex-col items-center text-[12px] text-slate-600"><span className="whitespace-nowrap">{hour(x.h)}</span><SkyArt sky={x.sky} night={x.night} size={28} label={t(`sky.${x.sky}`)} />{x.f != null && <b className="text-[13px] font-semibold text-[#0b1f3a]">{x.f}°</b>}<span className={x.pct >= RAIN_PCT ? "font-bold text-[#1d5fa8]" : ""}>{x.pct}%</span></li>)}</ul>}
        </div>}
      <Place open={place} onClose={() => setPlace(false)} onSaved={() => { setPlace(false); wx.reload(); }} />
    </section>
  );
}

function Place({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (v.trim().length < 5) return setErr(t("wxNotFound"));
    setBusy(true); setErr("");
    const r = await fetch("/api/jobs/routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "shop", address: v }) }).then((x) => x.json()).catch(() => ({ error: "net" })) as { ok?: boolean; error?: string };
    setBusy(false);
    if (r.ok) onSaved(); else setErr(r.error === "not_found" ? t("wxNotFound") : tc("cantSave"));
  }
  return (
    <FloatModal open={open} onClose={onClose} label={t("wxAddr")} width={460}>
      <form onSubmit={save} className="flex min-h-[250px] flex-col px-5 pb-5 pt-4">
        <div className="flex items-center justify-between"><b className="text-[17px] text-[#0b1f3a]">{t("wxAddr")}</b><FloatClose onClick={onClose} label={tc("close")} /></div>
        <p className="mb-3 text-[14px] text-slate-600">{t("wxAddrSub")}</p>
        <StreetAutocomplete value={v} onChange={setV} onPick={(a) => setV([a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && x.trim()).join(", "))} country="US" placeholder={t("wxAddrPh")} className={`${inputClass} h-11`} inputProps={{ "aria-label": t("wxAddr"), autoComplete: "off" }} />
        {err && <p role="alert" className="mt-2 text-[14px] font-semibold text-[#be123c]">{err}</p>}
        <div className="mt-auto flex justify-end gap-2 pt-4"><button type="button" onClick={onClose} className={pBtn}>{tc("cancel")}</button><button type="submit" disabled={busy} className={pPri}>{busy ? tc("saving") : tc("save")}</button></div>
      </form>
    </FloatModal>
  );
}

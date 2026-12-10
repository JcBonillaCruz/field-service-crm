"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import Avatar from "@/components/Avatar";
import SelectMenu from "@/components/ui/SelectMenu";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import { inputClass } from "@/components/customers/ui";
import { askConfirm } from "@/lib/confirm";
import { CalVisit, TeamMember, addDays, dayStart, isoDay, receivesJobs, sameDay, startOfWeek } from "@/lib/jobs";
import { EndKind, Plan, RoutePoints, StartKind, fmtDrive, fmtMiles } from "@/lib/routes";
import type { PlaceAddress } from "@/lib/places";

const RouteMap = dynamic(() => import("@/components/jobs/routes/RouteMap"), { ssr: false });

// =====================================================================
// Paso 11.3 · Ventana "Optimizar rutas"
//  1. Días (este día o la semana) y colaboradores.
//  2. Punto de salida y de regreso de cada persona (casa, taller u otra dirección).
//  3. Calcular: orden nuevo con horas, millas y minutos de manejo, antes vs. ahora, línea en el mapa.
//  4. Aplicar: mueve las visitas, avisa al colaborador ("tu ruta cambió") y, si se elige, al cliente.
// Nada cambia hasta tocar Aplicar.
// =====================================================================
type Shop = { address: string | null; lat: number | null; lng: number | null; suggest?: string | null };
type Setup = { points: RoutePoints[]; shop: Shop; ors: boolean; notifyCustomer: string; needsSql?: boolean };
const placeLine = (a: PlaceAddress) => [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && x.trim()).join(", ");

function Circle({ on, color = "#0f766e" }: { on: boolean; color?: string }) {
  return (
    <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: on ? color : "#cbd5e1", background: on ? color : "#fff" }}>
      {on && <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3 3 7-7" /></svg>}
    </span>
  );
}

function AddressField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <StreetAutocomplete value={value} onChange={onChange} onPick={(a) => onChange(placeLine(a))} country="US" placeholder={placeholder}
      className={`${inputClass} h-10`} inputProps={{ "aria-label": label, autoComplete: "off" }} />
  );
}

// Puntos de una persona
function PersonPoints({ m, initial, shopReady, onSaved }: { m: TeamMember; initial: RoutePoints | null; shopReady: boolean; onSaved: (p: RoutePoints) => void }) {
  const t = useTranslations("routes");
  const [sk, setSk] = useState<StartKind>(initial?.start_kind ?? "shop");
  const [ek, setEk] = useState<EndKind>(initial?.end_kind ?? "same");
  const [home, setHome] = useState(initial?.home_address ?? "");
  const [sAddr, setSAddr] = useState(initial?.start_address ?? "");
  const [eAddr, setEAddr] = useState(initial?.end_address ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const dirty = sk !== (initial?.start_kind ?? "shop") || ek !== (initial?.end_kind ?? "same") || home !== (initial?.home_address ?? "") || sAddr !== (initial?.start_address ?? "") || eAddr !== (initial?.end_address ?? "");
  const needHome = sk === "home" || ek === "home";

  async function save() {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/jobs/routes", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "points", points: { user_id: m.user_id, start_kind: sk, end_kind: ek, home_address: home, start_address: sAddr, end_address: eAddr } }) })
      .then((x) => x.json()).catch(() => ({ error: "net" })) as { ok?: boolean; points?: RoutePoints; error?: string };
    setBusy(false);
    if (r.ok && r.points) { onSaved(r.points); setMsg({ text: t("saved"), ok: true }); return; }
    const e = r.error ?? "";
    setMsg({ ok: false, text: e.startsWith("not_found") ? t("eNotFound") : e.startsWith("geo_fail") ? t("eGeo") : e === "need_home" ? t("eHome") : e === "need_start" || e === "need_end" ? t("eOther") : t("eSave") });
  }

  const startOpts = [{ value: "shop", label: t("k.shop") }, { value: "home", label: t("k.home") }, { value: "other", label: t("k.other") }, { value: "first_job", label: t("k.first_job") }];
  const endOpts = [{ value: "same", label: t("k.same") }, { value: "shop", label: t("k.shop") }, { value: "home", label: t("k.home") }, { value: "other", label: t("k.other") }, { value: "last_job", label: t("k.last_job") }];
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2.5 flex items-center gap-2.5">
        <Avatar name={m.full_name} url={m.avatar_url} seed={m.user_id} size={30} />
        <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[#0b1f3a]">{m.full_name}</p>
        {msg && <span className={`shrink-0 text-[12px] font-medium ${msg.ok ? "text-[#0f766e]" : "text-[#be123c]"}`}>{msg.text}</span>}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("startsAt")}</span>
          <SelectMenu ariaLabel={t("startsAt")} value={sk} onChange={(v) => setSk(v as StartKind)} options={startOpts} /></div>
        <div><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("endsAt")}</span>
          <SelectMenu ariaLabel={t("endsAt")} value={ek} onChange={(v) => setEk(v as EndKind)} options={endOpts} /></div>
        {needHome && <div className="sm:col-span-2"><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("homeAddr")}</span>
          <AddressField value={home} onChange={setHome} placeholder={t("addrPh")} label={t("homeAddr")} /></div>}
        {sk === "other" && <div className="sm:col-span-2"><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("startAddr")}</span>
          <AddressField value={sAddr} onChange={setSAddr} placeholder={t("addrPh")} label={t("startAddr")} /></div>}
        {ek === "other" && <div className="sm:col-span-2"><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("endAddr")}</span>
          <AddressField value={eAddr} onChange={setEAddr} placeholder={t("addrPh")} label={t("endAddr")} /></div>}
      </div>
      {(sk === "shop" || ek === "shop") && !shopReady && <p className="mt-2 text-[12px] text-[#b45309]">{t("noShopYet")}</p>}
      {dirty && (
        <div className="mt-2.5 flex justify-end">
          <button type="button" onClick={save} disabled={busy}
            className="h-9 whitespace-nowrap rounded-lg bg-[#0f766e] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-60">{busy ? t("saving") : t("save")}</button>
        </div>
      )}
    </li>
  );
}

export default function RouteOptimizer({ anchor, weekStartsOn, businessDays, visits, team, onClose, onApplied }: {
  anchor: Date; weekStartsOn: number; businessDays: number[]; visits: CalVisit[]; team: TeamMember[];
  onClose: () => void; onApplied: (msg: string) => void;
}) {
  const t = useTranslations("routes");
  const tag = intlTag(useLocale());
  const time = (iso: string) => new Date(iso).toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" });
  const dayLabel = (d: Date) => d.toLocaleDateString(tag, { weekday: "short", month: "numeric", day: "numeric" });

  const [mode, setMode] = useState<"day" | "week">("day");
  const weekDays = useMemo(() => {
    const s = startOfWeek(anchor, weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => addDays(s, i)).filter((d) => businessDays.includes(d.getDay()));
  }, [anchor, weekStartsOn, businessDays]);
  const days = mode === "day" ? [dayStart(anchor)] : weekDays;

  // Colaboradores: quien recibe trabajos o tiene alguno en estas fechas; marcados de inicio los que tienen trabajos ese día
  const withJobs = useMemo(() => new Set(visits.filter((v) => sameDay(new Date(v.starts_at), anchor) && v.visit_status === "scheduled").flatMap((v) => v.tech_ids)), [visits, anchor]);
  const people = useMemo(() => team.filter((m) => receivesJobs(m) || visits.some((v) => v.tech_ids.includes(m.user_id))), [team, visits]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(people.filter((m) => withJobs.has(m.user_id)).map((m) => m.user_id).concat(withJobs.size ? [] : people.map((m) => m.user_id))));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const [setup, setSetup] = useState<Setup | null>(null);
  const [showPoints, setShowPoints] = useState(false);
  const [shopAddr, setShopAddr] = useState("");
  const [shopMsg, setShopMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [shopBusy, setShopBusy] = useState(false);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [err, setErr] = useState("");
  const [notifyCust, setNotifyCust] = useState(false);
  const [mobileMap, setMobileMap] = useState(false);

  useEffect(() => {
    fetch("/api/jobs/routes", { cache: "no-store" }).then((r) => r.json()).then((d: Setup) => {
      setSetup(d);
      setShopAddr(d.shop?.address ?? d.shop?.suggest ?? "");
      setNotifyCust(d.notifyCustomer === "always");
      // Si falta el taller o alguien no tiene punto de salida, se abre la sección de puntos
      if (!d.shop?.lat) setShowPoints(true);
    }).catch(() => setSetup({ points: [], shop: { address: null, lat: null, lng: null }, ors: false, notifyCustomer: "ask" }));
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !applying) onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, applying]);

  const pointsOf = useMemo(() => new Map((setup?.points ?? []).map((p) => [p.user_id, p])), [setup]);
  const memberOf = useMemo(() => new Map(team.map((m) => [m.user_id, m])), [team]);

  async function saveShop() {
    setShopBusy(true); setShopMsg(null);
    const r = await fetch("/api/jobs/routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "shop", address: shopAddr }) })
      .then((x) => x.json()).catch(() => ({ error: "net" })) as { ok?: boolean; shop?: Shop; error?: string };
    setShopBusy(false);
    if (r.ok && r.shop) { setSetup((s) => (s ? { ...s, shop: r.shop! } : s)); setShopMsg({ text: t("saved"), ok: true }); }
    else setShopMsg({ ok: false, text: r.error === "not_found" ? t("eNotFound") : r.error === "geo_fail" ? t("eGeo") : t("eSave") });
  }

  const calc = useCallback(async () => {
    setBusy(true); setErr(""); setPlans(null);
    const ranges = days.map((d) => ({ day: isoDay(d), from: dayStart(d).toISOString(), to: addDays(dayStart(d), 1).toISOString() }));
    const r = await fetch("/api/jobs/routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "plan", ranges, users: Array.from(sel) }) })
      .then((x) => x.json()).catch(() => ({ error: "net" })) as { plans?: Plan[]; error?: string; needsSql?: boolean };
    setBusy(false);
    if (r.needsSql) return setErr(t("needsSql"));
    if (!r.plans) return setErr(t("eCalc"));
    setPlans(r.plans);
    const useful = r.plans.filter((p) => p.stops.length > 0 && p.changed);
    setPick(new Set(useful.map((p) => p.key)));
    setFocus(r.plans.find((p) => p.stops.length)?.key ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.map((d) => isoDay(d)).join(","), sel, t]);

  async function apply() {
    const chosen = (plans ?? []).filter((p) => pick.has(p.key));
    if (!chosen.length) return;
    const moved = chosen.reduce((n, p) => n + p.stops.filter((s) => s.new_start !== s.old_start).length, 0);
    const confirmed = chosen.reduce((n, p) => n + p.stops.filter((s) => s.confirmed && s.new_start !== s.old_start).length, 0);
    if (!(await askConfirm({
      title: t("applyQ", { n: chosen.length }),
      message: `${t("applyMsg", { n: moved })}${confirmed ? ` ${t("applyConfirmed", { n: confirmed })}` : ""}${notifyCust ? ` ${t("applyCust")}` : ""}`,
      confirmLabel: t("apply"), tone: "green",
    }))) return;
    setApplying(true); setErr("");
    const r = await fetch("/api/jobs/routes", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "apply", notifyCustomers: notifyCust, plans: chosen.map((p) => ({ user_id: p.user_id, day: p.day, stops: p.stops, after: p.after, before: p.before, geometry: p.geometry, start: p.start, end: p.end, engine: p.engine })) }) })
      .then((x) => x.json()).catch(() => ({ error: "net" })) as { ok?: boolean; moved?: number; failed?: string[]; customers?: number; noEmail?: number; error?: string };
    setApplying(false);
    if (!r.ok) return setErr(t("eApply"));
    if (r.failed?.length) setErr(t("someFailed", { n: r.failed.length }));
    onApplied(t("applied", { n: r.moved ?? 0 }) + (r.customers ? ` ${t("custSent", { n: r.customers })}` : "") + (r.noEmail ? ` ${t("custNoEmail", { n: r.noEmail })}` : ""));
    if (!r.failed?.length) onClose();
  }

  const shown = (plans ?? []).filter((p) => p.stops.length || p.skipped.length || p.fixed.length);
  const focused = shown.find((p) => p.key === focus) ?? null;
  const focusColor = focused ? memberOf.get(focused.user_id)?.color ?? "#0f766e" : "#0f766e";
  const totals = (plans ?? []).filter((p) => pick.has(p.key)).reduce((a, p) => ({ mi: a.mi + (p.before.miles - p.after.miles), min: a.min + (p.before.min - p.after.min) }), { mi: 0, min: 0 });
  const noStartPeople = Array.from(sel).filter((id) => { const p = pointsOf.get(id); const k = p?.start_kind ?? "shop"; return k === "shop" ? !setup?.shop?.lat : k === "home" ? p?.home_lat == null : k === "other" ? p?.start_lat == null : false; });

  return (
    <div className="fixed inset-0 z-[80] flex bg-slate-900/45 backdrop-blur-[2px] sm:p-4 lg:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !applying) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t("title")} className="mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col overflow-hidden bg-[#f4f6f8] shadow-2xl sm:rounded-2xl">
        {/* Encabezado */}
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e9f7f4] text-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="6" r="2.2" /><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-semibold text-[#0b1f3a]">{t("title")}</p>
            <p className="truncate text-[12.5px] text-slate-500">{setup?.ors ? t("engineOrs") : t("engineBasic")}</p>
          </div>
          <button type="button" onClick={onClose} disabled={applying} aria-label={t("close")} className="group flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[#fff1f2] hover:text-[#e11d48]">
            <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform duration-200 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
          {/* Izquierda: opciones y resultados */}
          <div className={`min-h-0 overflow-y-auto p-3 sm:p-4 ${mobileMap ? "hidden lg:block" : ""}`}>
            {setup?.needsSql && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-800">{t("needsSql")}</p>}

            <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="mb-2 text-[13px] font-semibold text-[#0b1f3a]">{t("when")}</p>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {(["day", "week"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => { setMode(k); setPlans(null); }} className="flex items-center gap-2 text-[13.5px] text-slate-700">
                    <Circle on={mode === k} />{k === "day" ? t("thisDay", { d: dayLabel(anchor) }) : t("thisWeek", { n: weekDays.length })}
                  </button>
                ))}
              </div>
              <p className="mb-2 mt-3.5 text-[13px] font-semibold text-[#0b1f3a]">{t("who")}</p>
              {!people.length ? <p className="text-[13px] text-slate-500">{t("noPeople")}</p> : (
                <div className="flex flex-wrap gap-1.5">
                  {people.map((m) => {
                    const on = sel.has(m.user_id);
                    return (
                      <button key={m.user_id} type="button" onClick={() => { toggle(m.user_id); setPlans(null); }} aria-pressed={on}
                        className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border pl-1 pr-2.5 text-[12.5px] font-medium transition-colors ${on ? "border-transparent bg-[#e9f7f4] text-[#0b1f3a]" : "border-slate-200 bg-white text-slate-500 hover:border-[#14a39a]"}`}>
                        <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: on ? m.color : "#cbd5e1" }}>{m.initials}</span>
                        {m.full_name.split(" ")[0]}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Puntos de salida y regreso */}
            <section className="mt-3 rounded-2xl border border-slate-200 bg-white">
              <button type="button" onClick={() => setShowPoints((x) => !x)} aria-expanded={showPoints} className="flex w-full items-center gap-2 px-3.5 py-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-[#0b1f3a]">{t("points")}</span>
                  <span className="block truncate text-[12px] text-slate-500">{noStartPeople.length ? t("pointsMissing", { n: noStartPeople.length }) : t("pointsHint")}</span>
                </span>
                {noStartPeople.length > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-[#f59e0b]" />}
                <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${showPoints ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
              </button>
              {showPoints && setup && (
                <div className="space-y-3 border-t border-slate-100 p-3">
                  <div>
                    <span className="mb-1 block text-[12px] font-medium text-slate-500">{t("shopAddr")}</span>
                    <div className="flex gap-2">
                      <div className="min-w-0 flex-1"><AddressField value={shopAddr} onChange={setShopAddr} placeholder={t("addrPh")} label={t("shopAddr")} /></div>
                      {shopAddr.trim() !== (setup.shop?.address ?? "") && (
                        <button type="button" onClick={saveShop} disabled={shopBusy || !shopAddr.trim()}
                          className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-[#0f766e] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-60">{shopBusy ? t("saving") : t("save")}</button>
                      )}
                    </div>
                    {shopMsg ? <p className={`mt-1 text-[12px] ${shopMsg.ok ? "text-[#0f766e]" : "text-[#be123c]"}`}>{shopMsg.text}</p>
                      : !setup.shop?.address && setup.shop?.suggest ? <p className="mt-1 text-[12px] text-slate-500">{t("shopSuggest")}</p> : null}
                  </div>
                  <ul className="space-y-2">
                    {people.filter((m) => sel.has(m.user_id)).map((m) => (
                      <PersonPoints key={m.user_id} m={m} initial={pointsOf.get(m.user_id) ?? null} shopReady={Boolean(setup.shop?.lat)}
                        onSaved={(p) => { setSetup((s) => (s ? { ...s, points: [...s.points.filter((x) => x.user_id !== p.user_id), p] } : s)); setPlans(null); }} />
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <button type="button" onClick={calc} disabled={busy || !sel.size}
              className="group mt-3 flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0f766e] text-[14.5px] font-semibold text-white shadow-sm shadow-[#0f766e]/25 transition-all hover:-translate-y-px hover:bg-[#0c5f59] disabled:translate-y-0 disabled:opacity-60">
              {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> :
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] transition-transform duration-200 group-hover:rotate-12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m13 2-9 12h7l-1 8 9-12h-7z" /></svg>}
              {busy ? t("calculating") : plans ? t("recalc") : t("calc")}
            </button>
            {err && <p className="mt-2 rounded-lg bg-[#fff1f2] px-3 py-2 text-[12.5px] text-[#be123c]">{err}</p>}

            {/* Resultados */}
            {plans && !shown.length && <p className="mt-3 rounded-xl bg-white px-3.5 py-3 text-[13px] text-slate-500 ring-1 ring-slate-200">{t("nothing")}</p>}
            {shown.length > 0 && (
              <div className="mt-3 space-y-2.5">
                {shown.map((p) => {
                  const m = memberOf.get(p.user_id);
                  const on = pick.has(p.key), isF = focus === p.key;
                  const savedMi = p.before.miles - p.after.miles, savedMin = p.before.min - p.after.min;
                  const d = new Date(`${p.day}T12:00:00`);
                  return (
                    <div key={p.key} onClick={() => setFocus(p.key)}
                      className={`cursor-pointer rounded-2xl border bg-white p-3 transition-shadow ${isF ? "border-[#14a39a] shadow-[0_0_0_3px_rgba(20,163,154,0.12)]" : "border-slate-200 hover:shadow-sm"}`}
                      style={{ borderLeft: `3px solid ${m?.color ?? "#94a3b8"}` }}>
                      <div className="flex items-center gap-2.5">
                        {p.stops.length > 0 && p.changed && (
                          <button type="button" aria-pressed={on} aria-label={t("include")} onClick={(e) => { e.stopPropagation(); setPick((s) => { const n = new Set(s); if (n.has(p.key)) n.delete(p.key); else n.add(p.key); return n; }); }}>
                            <Circle on={on} />
                          </button>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{m?.full_name ?? t("someone")} <span className="font-normal text-slate-400">· {dayLabel(d)}</span></span>
                          <span className="block text-[12px] text-slate-500">
                            {p.stops.length ? <>{t("stops", { n: p.stops.length })} · {fmtMiles(p.after.miles)} · {fmtDrive(p.after.min)}</> : t("noMovable")}
                          </span>
                        </span>
                        {p.stops.length > 0 && (p.changed && (savedMi > 0.2 || savedMin > 1)
                          ? <span className="shrink-0 rounded-full bg-[#e7f6f1] px-2 py-0.5 text-[11.5px] font-semibold text-[#0f766e]">−{fmtMiles(Math.max(0, savedMi))} · −{fmtDrive(Math.max(0, savedMin))}</span>
                          : <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] font-medium text-slate-500">{p.changed ? t("timesOnly") : t("alreadyBest")}</span>)}
                      </div>

                      {isF && (
                        <div className="mt-2.5 border-t border-slate-100 pt-2">
                          {p.stops.length > 0 && <p className="mb-1.5 text-[12px] text-slate-500">{t("beforeAfter", { a: `${fmtMiles(p.before.miles)} · ${fmtDrive(p.before.min)}`, b: `${fmtMiles(p.after.miles)} · ${fmtDrive(p.after.min)}` })}</p>}
                          {p.noStart && <p className="mb-1.5 rounded-lg bg-[#fff6e6] px-2.5 py-1.5 text-[12px] text-[#92400e]">{t("noStartWarn")}</p>}
                          {p.start && <p className="flex items-center gap-2 py-1 text-[12.5px] text-slate-600"><span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#0b1f3a] text-[10px] text-white">⌂</span>{t("leaves", { p: p.start.label === "Shop" ? t("k.shop") : p.start.label === "Home" ? t("k.home") : p.start.label })}</p>}
                          {p.fixed.length > 0 && <p className="py-1 text-[12px] text-slate-500">{t("fixedNote", { n: p.fixed.length })}</p>}
                          <ol>
                            {p.stops.map((s, i) => {
                              const moved = s.new_start !== s.old_start;
                              return (
                                <li key={s.visit_id} className="flex items-start gap-2 py-1.5">
                                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold text-white" style={{ background: m?.color ?? "#0f766e" }}>{i + 1}</span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13px] font-medium text-[#0b1f3a]">{s.customer_name}</span>
                                    <span className="block truncate text-[11.5px] text-slate-500">{i > 0 || p.start ? `${t("drive", { t: fmtDrive(s.drive_min), m: fmtMiles(s.miles) })} · ` : ""}{s.address}</span>
                                    {moved && s.confirmed && <span className="mt-0.5 inline-block rounded bg-[#fff6e6] px-1.5 text-[11px] font-medium text-[#b45309]">{t("confirmedWarn")}</span>}
                                  </span>
                                  <span className="shrink-0 text-right">
                                    <span className={`block text-[12.5px] font-semibold ${moved ? "text-[#0f766e]" : "text-[#0b1f3a]"}`}>{time(s.new_start)}</span>
                                    {moved && <span className="block text-[11px] text-slate-400 line-through">{time(s.old_start)}</span>}
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                          {p.end && <p className="flex items-center gap-2 py-1 text-[12.5px] text-slate-600"><span className="flex h-5 w-5 items-center justify-center rounded-md bg-slate-500 text-[10px] text-white">⚑</span>{t("returns", { p: p.end.label === "Shop" ? t("k.shop") : p.end.label === "Home" ? t("k.home") : p.end.label })}</p>}
                          {p.skipped.map((s) => (
                            <p key={s.visit_id} className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600">
                              {s.customer_name} · {s.why === "no_coords" ? t("skipNoAddr") : t("skipLead", { name: memberOf.get(s.lead_name ?? "")?.full_name ?? t("someone") })}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Derecha: mapa (en el celular se abre con el botón Mapa) */}
          <div className={`relative min-h-0 border-slate-200 bg-white lg:block lg:border-l ${mobileMap ? "block" : "hidden"}`}>
            <RouteMap plan={focused} color={focusColor} labels={{ start: t("start"), end: t("end") }} />
            {!focused && <div className="pointer-events-none absolute left-1/2 top-6 z-[500] -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-4 py-2 text-[12.5px] text-slate-500 shadow-sm ring-1 ring-slate-200">{t("mapHint")}</div>}
          </div>
        </div>

        {/* Pie: avisar al cliente + aplicar */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
          <button type="button" onClick={() => setMobileMap((x) => !x)} className="h-10 whitespace-nowrap rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 lg:hidden">{mobileMap ? t("list") : t("map")}</button>
          <button type="button" role="switch" aria-checked={notifyCust} onClick={() => setNotifyCust((x) => !x)} className="flex min-w-0 items-center gap-2.5">
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${notifyCust ? "bg-[#0f766e]" : "bg-slate-300"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${notifyCust ? "left-[22px]" : "left-0.5"}`} />
            </span>
            <span className="truncate text-[13px] text-slate-700">{t("notifyCust")}</span>
          </button>
          <span className="flex-1" />
          {pick.size > 0 && (totals.mi > 0.2 || totals.min > 1) && <span className="hidden text-[12.5px] text-slate-500 sm:inline">{t("saves", { m: fmtMiles(Math.max(0, totals.mi)), t: fmtDrive(Math.max(0, totals.min)) })}</span>}
          <button type="button" onClick={apply} disabled={!pick.size || applying}
            className="h-10 whitespace-nowrap rounded-xl bg-[#0f766e] px-4 text-[14px] font-semibold text-white shadow-sm shadow-[#0f766e]/25 transition-all hover:-translate-y-px hover:bg-[#0c5f59] disabled:translate-y-0 disabled:opacity-50">
            {applying ? t("applying") : t("applyN", { n: pick.size })}
          </button>
        </div>
      </div>
    </div>
  );
}

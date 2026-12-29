"use client";

import Link from "next/link";
import RowActions from "@/components/ui/RowActions";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { Icon, type IconName } from "@/components/seo/icons";
import { OutlineTag } from "@/components/AppIcons";
import { ScoreRing } from "@/components/seo/ExamCharts";
import { TechDot } from "@/components/jobs/EventBar";
import { SeoClientRow, SeoClientState, SeoKind, SeoMember, SeoTask, dayDiff, fmtDate } from "@/lib/seo";

// Paso M.5a · Piezas que comparten las pantallas de Marketing
export const sCard = "rounded-2xl border border-[#e3e9ec] bg-white";
export const sH2 = "text-[16px] font-semibold text-[#0b1f3a]";
export const sSub = "text-[12.5px] text-[#55657a]";
export const sPri = "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[11px] bg-[#0b1f3a] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60";
export const sSec = "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[11px] border border-[#cfd8dd] bg-white px-4 text-[13.5px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] disabled:opacity-60";
export const sLink = "whitespace-nowrap text-[13px] font-semibold text-[#0f766e] transition-colors hover:text-[#0b1f3a]";
export const sInput = "h-11 w-full rounded-[11px] border border-[#cbd5df] bg-white px-3.5 text-[16px] font-medium text-[#0b1f3a] outline-none placeholder:font-normal placeholder:text-[#5b6b80] focus:border-[#0b1f3a] sm:text-[15px]";
export const sLabel = "mb-1.5 block text-[13px] font-semibold text-[#0b1f3a]";
export const PAGE = "min-h-full px-4 pb-24 pt-5 text-[#0b1f3a] sm:px-7 lg:pb-10";

export { Icon };
export type { IconName };

// Fechas en palabras: Hoy, Mañana, 5 ene, Atrasada
// El servidor corre en otra zona horaria: las horas se escriben ya en el navegador (si no, React vuelve a dibujar la pantalla entera)
const never = () => () => {};
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);
export function useSeoFmt(today: string) {
  const here = useInBrowser();
  const t = useTranslations("seo");
  const tag = intlTag(useLocale());
  return useMemo(() => {
    const short = (d: string) => fmtDate(d, tag, { day: "numeric", month: "short", ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) }).replace(".", "");
    const long = (d: string) => fmtDate(d, tag, { day: "numeric", month: "long", ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
    const near = (d: string) => { const n = dayDiff(d, today); return n === 0 ? t("today") : n === 1 ? t("tomorrow") : n === -1 ? t("yesterday") : short(d); };
    const month = (d: string) => fmtDate(d, tag, { month: "long" });
    const full = (d: string) => { const s = fmtDate(d, tag, { weekday: "long", day: "numeric", month: "long" }); return s.charAt(0).toUpperCase() + s.slice(1); };
    const money = (n: number) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
    // Fecha y hora guardada en la base → día de quien lo ve
    const stamp = (iso: string) => { if (!here) return ""; const d = new Date(iso); return near(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`); };
    return { t, tag, short, long, near, month, full, money, stamp, here };
  }, [t, tag, today, here]);
}

export const waitDays = (x: SeoTask) => (x.waiting_since ? Math.max(0, Math.floor((Date.now() - new Date(x.waiting_since).getTime()) / 864e5)) : 0);

// Etiqueta de fecha de una tarea
export function DueTag({ task, today }: { task: SeoTask; today: string }) {
  const f = useSeoFmt(today);
  if (task.status === "done") return <OutlineTag tone="green">{task.done_at ? f.stamp(task.done_at) : f.t("st.done")}</OutlineTag>;
  if (task.status === "waiting") return <OutlineTag tone="orange">{f.t("nDays", { n: waitDays(task) })}</OutlineTag>;
  const n = dayDiff(task.due, today);
  return <OutlineTag tone={n < 0 ? "red" : n === 0 ? "teal" : "gray"}>{n < 0 ? f.t("lateN", { n: -n }) : f.near(task.due)}</OutlineTag>;
}

export function Who({ id, team, size = 26 }: { id: string | null; team: SeoMember[]; size?: number }) {
  const t = useTranslations("seo");
  const m = team.find((x) => x.user_id === id);
  if (m) return <TechDot t={{ initials: m.initials, color: m.color, avatar_url: m.avatar_url, name: m.full_name }} size={size} ring={false} />;
  return <span title={t("nobody")} aria-label={t("nobody")} className="flex shrink-0 items-center justify-center rounded-full border border-dashed border-slate-400 text-slate-500" style={{ width: size, height: size }}><Icon n="people" size={size * 0.52} /></span>;
}

export function TickBox({ on, onClick, label, disabled }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className="group/tick -m-2.5 flex h-10 w-10 shrink-0 items-center justify-center disabled:opacity-50">
      <span className={`flex h-[20px] w-[20px] items-center justify-center rounded-[6px] border-[1.6px] transition-colors ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-[#8fa1ac] bg-white group-hover/tick:border-[#0f766e]"}`}>{on && <Icon n="check" size={13} color="#fff" width={3} />}</span>
    </button>
  );
}

// Avance en círculo (en vez de línea): se llena con animación
export function Ring({ done, n, size = 88, label, sub }: { done: number; n: number; size?: number; label: string; sub?: string }) {
  const pct = n ? Math.round((done / n) * 100) : 0, stroke = Math.max(4, size * 0.095), r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={n} aria-valuenow={done} className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg aria-hidden="true" viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90" fill="none" strokeWidth={stroke}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#e8edf0" />
        {pct > 0 && <circle cx={size / 2} cy={size / 2} r={r} stroke="#0f766e" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: "stroke-dashoffset 600ms cubic-bezier(.2,.8,.2,1)" }} />}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center font-semibold tabular-nums leading-none" style={{ fontSize: size * (size < 60 ? 0.27 : 0.22) }}>{n ? `${pct}%` : "—"}{sub && <span className="mt-1 text-[11.5px] font-medium text-[#55657a]">{sub}</span>}</span>
    </span>
  );
}

// Aviso de abajo, con "Deshacer" cuando se puede
export function useSeoToast() {
  const t = useTranslations("seo");
  const [m, setM] = useState<{ text: string; undo?: () => void } | null>(null);
  const say = useCallback((text: string, undo?: () => void) => setM(text ? { text, undo } : null), []);
  useEffect(() => { if (!m) return; const x = setTimeout(() => setM(null), m.undo ? 7000 : 2800); return () => clearTimeout(x); }, [m]);
  const node = m && (
    <div role="status" className="fixed bottom-6 left-1/2 z-[95] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-xl bg-[#0b1f3a] py-1.5 pl-4 pr-1.5 text-sm text-white shadow-xl animate-[bp-fade_0.2s_ease-out]">
      <span className="min-w-0 py-1 pr-2.5">{m.text}</span>
      {m.undo && <button type="button" onClick={() => { m.undo!(); setM(null); }} className="min-h-[36px] shrink-0 rounded-lg px-3 font-semibold text-[#5eead4] transition-colors hover:bg-white/10">{t("undo")}</button>}
    </div>
  );
  return [node, say] as const;
}

const TONE: Record<SeoClientState, "green" | "red" | "orange" | "teal" | "gray"> = { ok: "green", late: "red", waiting: "orange", finished: "teal", future: "gray", paused: "gray", ended: "gray" };
export function StateTag({ s }: { s: SeoClientState }) { const t = useTranslations("seo"); return <OutlineTag tone={TONE[s]}>{t(`state.${s}`)}</OutlineTag>; }
export const clientHref = (id: string, tab?: string) => `/dashboard/marketing/clients/${id}${tab ? `?tab=${tab}` : ""}`;

// Iniciales del cliente en un círculo (el color sale de su id)
const TINTS = ["#1f4f8f", "#0f766e", "#7a3e9d", "#8a4b16", "#a32a4e", "#33506f"];
export function ClientDot({ id, name, size = 32 }: { id: string; name: string; size?: number }) {
  const w = name.trim().split(/\s+/), i = `${w[0]?.[0] ?? "?"}${w[1]?.[0] ?? ""}`.toUpperCase();
  return <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.36, background: TINTS[Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length] }}>{i}</span>;
}

// Clientes con su avance: tabla en la computadora, tarjetas en el celular
// onEdit y onDelete: el lápiz y la papelera de siempre (RowActions), al pasar el mouse; en el celular se ven siempre
export function ClientTable({ rows, today, onEdit, onDelete }: { rows: SeoClientRow[]; today: string; onEdit: (id: string) => void; onDelete?: (id: string) => void }) {
  const act = (r: SeoClientRow, c: string) => <RowActions label={r.name} onEdit={() => onEdit(r.id)} onDelete={onDelete && (() => onDelete(r.id))} className={c} />;
  const f = useSeoFmt(today), t = f.t;
  const report = (r: SeoClientRow) => (r.report_due ? f.near(r.report_due) : r.report_done ? t("sent") : "—");
  const prog = (r: SeoClientRow) => <div className="flex items-center gap-2.5"><Ring size={42} done={r.done} n={r.n} label={t("progress")} /><span className="whitespace-nowrap text-[13px] tabular-nums">{t("nOf", { a: r.done, b: r.n })}</span></div>;
  const th = "border-b border-[#e3e9ec] px-5 py-2.5 text-left text-[12.5px] font-semibold text-[#55657a]", td = "relative border-b border-[#edf1f3] px-5 py-3 text-[13.5px] align-middle";
  return (<>
    <div className="hidden md:block">
      <table className="w-full table-fixed border-separate border-spacing-0">
        <thead><tr><th scope="col" className={`${th} w-[32%]`}>{t("client")}</th><th scope="col" className={`${th} w-[29%]`}>{t("progress")}</th><th scope="col" className={`${th} w-[14%]`}>{t("kind.report")}</th><th scope="col" className={th}>{t("stateCol")}</th><th aria-hidden="true" className={`${th} w-[116px]`} /></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className="group relative transition-colors hover:bg-[#f7fafb] [&:last-child>td]:border-b-0">
            <td className={td}><Link prefetch={false} href={clientHref(r.id)} className="flex min-w-0 items-center gap-2.5 outline-none focus-visible:underline"><ClientDot id={r.id} name={r.name} /><span className="min-w-0"><span className="block truncate text-[14px] font-semibold group-hover:text-[#0f766e]">{r.name}</span><span className={`block truncate ${sSub}`}>{r.package ?? t("noPackage")}</span></span></Link></td>
            <td className={td}><Link prefetch={false} tabIndex={-1} href={clientHref(r.id, "plan")} className="block">{prog(r)}</Link></td>
            <td className={`${td} whitespace-nowrap`}><Link prefetch={false} tabIndex={-1} href={clientHref(r.id, "plan")} className="block">{report(r)}</Link></td>
            <td className={td}><Link prefetch={false} tabIndex={-1} href={clientHref(r.id)} className="block"><StateTag s={r.state} /></Link></td>
            <td className={`${td} !pl-0 !pr-4`}>{act(r, "justify-end")}</td>
          </tr>))}</tbody>
      </table>
    </div>
    <ul className="md:hidden">{rows.map((r) => (
      <li key={r.id} className="relative border-t border-[#edf1f3] first:border-t-0"><Link prefetch={false} href={clientHref(r.id)} className="block px-4 py-3.5">
        <div className="flex items-center gap-2.5"><ClientDot id={r.id} name={r.name} /><div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-semibold">{r.name}</p><p className={`truncate ${sSub}`}>{r.package ?? t("noPackage")}</p></div><StateTag s={r.state} /></div>
        <div className="mt-2.5">{prog(r)}</div></Link>{act(r, "absolute bottom-4 right-4")}</li>))}</ul>
  </>);
}

// Tarjeta de un cliente: círculo del mes, avance por área, lo que hay que mejorar y lo que debe. Cada parte abre su pantalla.
function ClientCard({ r, today }: { r: SeoClientRow; today: string }) {
  const f = useSeoFmt(today), t = f.t;
  const plan = `/dashboard/marketing/plan?client=${r.id}`;
  const fix: { icon: IconName; text: string; href: string; tone: string }[] = [];
  if (r.late) fix.push({ icon: "clock", text: t("fx.late", { n: r.late }), href: plan, tone: "#a32020" });
  if (r.waiting) fix.push({ icon: "people", text: t("fx.waiting", { n: r.waiting }), href: `${plan}&status=waiting`, tone: "#97480c" });
  if (r.no_category) fix.push({ icon: "lock", text: t("fx.category"), href: clientHref(r.id), tone: "#55657a" });
  if (r.no_nap.length) fix.push({ icon: "store", text: t("fx.nap", { n: r.no_nap.length }), href: clientHref(r.id), tone: "#55657a" });
  if (r.no_access) fix.push({ icon: "tune", text: t("fx.access", { n: r.no_access }), href: clientHref(r.id), tone: "#55657a" });
  if (r.audit && r.audit.n) fix.push({ icon: "search", text: t("xa.cardLeft", { n: r.audit.n }), href: `/dashboard/marketing/audits/${r.audit.id}?tab=plan`, tone: "#55657a" });
  const row = "-mx-2 flex min-h-[36px] items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors hover:bg-[#f4f7f8]";
  return (
    <article aria-label={r.name} className={`${sCard} flex min-w-0 flex-col p-[18px]`}>
      <Link prefetch={false} href={clientHref(r.id)} className="group flex min-w-0 items-center gap-2.5"><ClientDot id={r.id} name={r.name} size={36} /><span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold group-hover:text-[#0f766e]">{r.name}</span><span className={`block truncate ${sSub}`}>{r.package ?? t("noPackage")}</span></span><StateTag s={r.state} /></Link>
      <div className="mt-4 flex items-center gap-4"><Link prefetch={false} href={plan} className="flex min-w-0 flex-1 items-center gap-[18px] rounded-xl transition-opacity hover:opacity-80">
        <Ring done={r.done} n={r.n} size={92} label={t("progress")} sub={r.n ? t("nOf", { a: r.done, b: r.n }) : undefined} />
        <span className="min-w-0 flex-1 space-y-1">{r.areas.length ? r.areas.map((a) => (
          <span key={a.k} className="flex items-center justify-between gap-2 text-[13px]"><span className="truncate text-[#33445a]">{t(`kind.${a.k}`)}</span><span className={`flex shrink-0 items-center gap-1 tabular-nums ${a.done === a.n ? "font-semibold text-[#17803d]" : "font-medium"}`}>{a.done === a.n && <Icon n="check" size={13} width={2.6} />}{a.done}/{a.n}</span></span>
        )) : <span className={sSub}>{t("noTasksMonth")}</span>}</span>
      </Link>
        {r.audit && <Link prefetch={false} href={`/dashboard/marketing/audits/${r.audit.id}`} className="flex shrink-0 flex-col items-center gap-1 rounded-xl transition-opacity hover:opacity-80"><ScoreRing n={r.audit.score} size={58} label={t("xa.card")} /><span className="text-[12px] text-[#55657a]">{t("xa.card")}</span></Link>}</div>
      <div className="mt-4 flex-1 border-t border-[#edf1f3] pt-3">
        <h3 className="text-[12.5px] font-semibold text-[#55657a]">{t("fx.title")}</h3>
        {fix.length ? <ul className="mt-0.5">{fix.map((x) => <li key={x.icon}><Link prefetch={false} href={x.href} className={row}><Icon n={x.icon} color={x.tone} /><span className="min-w-0 flex-1" style={{ color: x.tone === "#55657a" ? undefined : x.tone }}>{x.text}</span><span className="text-[#8fa1ac]"><Icon n="right" size={14} /></span></Link></li>)}</ul>
          : <p className="flex min-h-[36px] items-center gap-2.5 text-[13px]"><Icon n="check" color="#17803d" width={2.4} />{t("fx.none")}</p>}
      </div>
      <Link prefetch={false} href={clientHref(r.id, "billing")} className="group mt-3 flex min-h-[40px] items-center gap-2.5 border-t border-[#edf1f3] pt-3 text-[13px]">
        <Icon n="card" size={18} color={r.owed > 0 ? "#a32020" : "#64748b"} />
        <span className={`min-w-0 flex-1 ${r.owed > 0 ? "font-semibold text-[#a32020]" : ""}`}>{r.owed > 0 ? t(r.owed_late ? "fx.owedLate" : "fx.owed", { x: f.money(r.owed) }) : t("fx.paid")}</span>
        {r.next_bill && <span className={`shrink-0 group-hover:text-[#0f766e] ${sSub}`}>{r.next_bill <= today ? t("fx.billNow") : t("fx.next", { day: f.short(r.next_bill) })}</span>}
      </Link>
    </article>
  );
}
export function ClientCards({ rows, today, max = 12 }: { rows: SeoClientRow[]; today: string; max?: number }) {
  const [all, setAll] = useState(false);
  const t = useTranslations("seo");
  // Primero los que necesitan algo: atrasados, con deuda vencida, esperando
  const list = useMemo(() => [...rows].sort((a, b) => Number(b.late > 0) - Number(a.late > 0) || Number(b.owed_late) - Number(a.owed_late) || Number(b.waiting > 0) - Number(a.waiting > 0)), [rows]);
  return (<>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">{(all ? list : list.slice(0, max)).map((r) => <ClientCard key={r.id} r={r} today={today} />)}</div>
    {!all && list.length > max && <div className="mt-4 text-center"><button type="button" onClick={() => setAll(true)} className={sSec}>{t("seeAllN", { n: list.length })}</button></div>}
  </>);
}

// Una opción (circulito que se llena con su color)
export function Dots<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string; color?: string; sub?: string }[]; onChange: (v: V) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-x-5">
      {options.map((o) => {
        const on = o.value === value, c = o.color ?? "#0f766e";
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} className={`flex min-h-[40px] items-center gap-2 text-left text-[14px] ${on ? "font-semibold" : "font-medium text-[#33445a]"}`}>
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2" style={{ borderColor: on ? c : "#8fa1ac" }}>{on && <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />}</span>
            <span>{o.label}{o.sub && <span className={`block font-normal ${sSub}`}>{o.sub}</span>}</span>
          </button>
        );
      })}
    </div>
  );
}

export function useCopy(say: (m: string) => void) {
  const t = useTranslations("seo");
  return useCallback(async (text: string) => {
    try { await navigator.clipboard.writeText(text); say(t("copied")); return true; } catch { say(t("copyFail")); return false; }
  }, [say, t]);
}
export const kindOptions = (t: (k: string) => string): { value: SeoKind; label: string }[] => (["gbp", "web", "citations", "reviews", "map", "report", "other"] as SeoKind[]).map((k) => ({ value: k, label: t(`kind.${k}`) }));

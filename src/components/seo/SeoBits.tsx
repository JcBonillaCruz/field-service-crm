"use client";

import Link from "next/link";
import { useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { OutlineTag } from "@/components/AppIcons";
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

const D = {
  plus: "M12 5v14M5 12h14", check: "M5 12.5l4.5 4.5L19 7", copy: "M8 8h11v12H8zM5 16V4h11", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2",
  card: "M3 6h18v12H3zM3 10h18", people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6", calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  board: "M4 5h4.5v14H4zM10 5h4.5v9H10zM16 5h4v6h-4z", box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6", left: "M14.5 5.5 8 12l6.5 6.5", right: "M9.5 5.5 16 12l-6.5 6.5",
  store: "M4 10h16v10H4zM3 10l2-6h14l2 6M9 20v-6h6v6", pencil: "M4 20l1-4L16 5l3 3L8 19z", tune: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4",
} as const;
export type IconName = keyof typeof D;
export const Icon = ({ n, size = 16, color, width = 1.8 }: { n: IconName; size?: number; color?: string; width?: number }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} className="shrink-0" fill="none" stroke={color ?? "currentColor"} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"><path d={D[n]} /></svg>
);

// Fechas en palabras: Hoy, Mañana, 5 ene, Atrasada
export function useSeoFmt(today: string) {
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
    const stamp = (iso: string) => { const d = new Date(iso); return near(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`); };
    return { t, tag, short, long, near, month, full, money, stamp };
  }, [t, tag, today]);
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

export function Bar({ done, n, label }: { done: number; n: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={n} aria-valuenow={done} className="h-[7px] w-full overflow-hidden rounded-full bg-[#e8edf0]">
      <div className="h-full rounded-full bg-[#0f766e] transition-[width] duration-300" style={{ width: `${n ? (done / n) * 100 : 0}%` }} />
    </div>
  );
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
export function ClientTable({ rows, today }: { rows: SeoClientRow[]; today: string }) {
  const f = useSeoFmt(today), t = f.t;
  const report = (r: SeoClientRow) => (r.report_due ? f.near(r.report_due) : r.report_done ? t("sent") : "—");
  const prog = (r: SeoClientRow) => <div className="flex items-center gap-2.5"><Bar done={r.done} n={r.n} label={t("progress")} /><span className="whitespace-nowrap text-[13px] tabular-nums">{t("nOf", { a: r.done, b: r.n })}</span></div>;
  const th = "border-b border-[#e3e9ec] px-5 py-2.5 text-left text-[12.5px] font-semibold text-[#55657a]", td = "relative border-b border-[#edf1f3] px-5 py-3 text-[13.5px] align-middle";
  return (<>
    <div className="hidden md:block">
      <table className="w-full table-fixed border-separate border-spacing-0">
        <thead><tr><th scope="col" className={`${th} w-[32%]`}>{t("client")}</th><th scope="col" className={`${th} w-[29%]`}>{t("progress")}</th><th scope="col" className={`${th} w-[14%]`}>{t("kind.report")}</th><th scope="col" className={th}>{t("stateCol")}</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className="group relative transition-colors hover:bg-[#f7fafb] [&:last-child>td]:border-b-0">
            <td className={td}><Link prefetch={false} href={clientHref(r.id)} className="flex min-w-0 items-center gap-2.5 outline-none focus-visible:underline"><ClientDot id={r.id} name={r.name} /><span className="min-w-0"><span className="block truncate text-[14px] font-semibold group-hover:text-[#0f766e]">{r.name}</span><span className={`block truncate ${sSub}`}>{r.package ?? t("noPackage")}</span></span></Link></td>
            <td className={td}><Link prefetch={false} tabIndex={-1} href={clientHref(r.id, "plan")} className="block">{prog(r)}</Link></td>
            <td className={`${td} whitespace-nowrap`}><Link prefetch={false} tabIndex={-1} href={clientHref(r.id, "plan")} className="block">{report(r)}</Link></td>
            <td className={td}><Link prefetch={false} tabIndex={-1} href={clientHref(r.id)} className="block"><StateTag s={r.state} /></Link></td>
          </tr>))}</tbody>
      </table>
    </div>
    <ul className="md:hidden">{rows.map((r) => (
      <li key={r.id} className="border-t border-[#edf1f3] first:border-t-0"><Link prefetch={false} href={clientHref(r.id)} className="block px-4 py-3.5">
        <div className="flex items-center gap-2.5"><ClientDot id={r.id} name={r.name} /><div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-semibold">{r.name}</p><p className={`truncate ${sSub}`}>{r.package ?? t("noPackage")}</p></div><StateTag s={r.state} /></div>
        <div className="mt-2.5">{prog(r)}</div></Link></li>))}</ul>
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

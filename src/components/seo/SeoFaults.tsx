"use client";

import { ReactNode, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { OutlineTag } from "@/components/AppIcons";
import { SeoKind, shiftDay } from "@/lib/seo";
import type { Finding, Sev } from "@/lib/seo-audit";
import type { Text } from "@/lib/seo-audit-text";
import { TickBox, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { Win, useWin } from "@/components/seo/SeoWin";

// Paso M.5d4 · Ventanas del reporte: una falla con todo su detalle, y pasar varias al plan de trabajo
type T = (k: string, v?: Record<string, string | number>) => string;
export type NewTask = { id: string; kind: SeoKind; title: string; other: string; due: string; note: string[] };
// Urgente en 2 días, importante en una semana, detalle en dos. Nunca en fin de semana.
export const dueOf = (today: string, s: Sev) => { const x = shiftDay(today, s === "u" ? 2 : s === "i" ? 7 : 14), w = new Date(`${x}T12:00:00Z`).getUTCDay(); return shiftDay(x, w === 6 ? 2 : w === 0 ? 1 : 0); };
export async function apply(client: string, l: NewTask[], es: boolean): Promise<number | null> {
  const { data, error } = await createClient().rpc("seo_report_apply", { p_client: client, p: l.map((x) => ({ id: x.id.replace(/\|/g, " ").slice(0, 240), kind: x.kind, title: x.title.slice(0, 160), due: x.due, tr: { [es ? "en" : "es"]: x.other.slice(0, 160) }, note: x.note.filter(Boolean).join("\n").slice(0, 2000) })) });
  return error ? null : Number(data ?? 0);
}
export function FaultWindow({ x, text, t, url, onClose, action }: { x: Finding; text: Text; t: T; url: (k: string) => string; onClose: () => void; action: ReactNode }) {
  const tc = useTranslations("common"), first = text.where.find((w) => w.k)?.k;
  const part = (k: string, body: ReactNode) => <div className="border-t border-[#edf1f3] py-3"><h3 className="text-[12.5px] font-semibold text-[#55657a]">{t(k)}</h3><div className="mt-0.5 whitespace-pre-line break-words text-[14px] leading-[1.55]">{body}</div></div>;
  return (
    <FloatModal open onClose={onClose} label={text.t} width={580}>
      <div className="flex shrink-0 items-start gap-3 px-6 pb-3 pt-5"><div className="min-w-0 flex-1"><h2 className="break-words text-[18px] font-bold leading-[1.35] text-[#0b1f3a]">{text.t}</h2><span className="mt-1.5 inline-flex"><OutlineTag tone={x.sev === "u" ? "red" : x.sev === "i" ? "orange" : "gray"}>{t(`sev.${x.sev}`)}</OutlineTag></span></div><FloatClose onClick={onClose} label={tc("close")} /></div>
      <div className="bp-scroll min-h-0 flex-1 overflow-y-auto px-6 text-[#0b1f3a]">
        {part("dWhere", <ul>{text.where.slice(0, 20).map((w) => <li key={w.label}>{w.k ? <a href={url(w.k)} target="_blank" rel="noreferrer" className="break-all hover:text-[#0f766e] hover:underline">{w.label}</a> : w.label}</li>)}</ul>)}
        {part("dNow", text.now)}{part("dWhy", text.why)}
        {part("dPut", <ul className="list-disc space-y-0.5 pl-5">{text.put.map((p, i) => <li key={i}>{p}</li>)}</ul>)}
        {text.keep && part("dKeep", text.keep)}
      </div>
      <div className="flex shrink-0 justify-end gap-2.5 border-t border-[#e3e9ec] px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5">{first && <a href={url(first)} target="_blank" rel="noreferrer" className={`${sSec} max-sm:flex-1`}>{t("open")}</a>}{action}</div>
    </FloatModal>);
}
export function MoveFaults({ list, clientId, es, f, t, onClose, onDone }: { list: (NewTask & { sev: Sev })[]; clientId: string; es: boolean; f: ReturnType<typeof useSeoFmt>; t: T; onClose: () => void; onDone: (n: number) => void }) {
  // Los detalles quedan sin marcar: que nadie llene el plan de un cliente sin querer
  const tc = useTranslations("common"), [rows] = useState(list.slice(0, 40)), [on, setOn] = useState(() => { const l = list.slice(0, 40), a = l.filter((x) => x.sev !== "d"); return (a.length ? a : l).map((x) => x.id); });
  const w = useWin(async () => { const n = await apply(clientId, rows.filter((x) => on.includes(x.id)), es); if (n === null) return tc("cantSave"); onDone(n); return null; }, onClose);
  const flip = (id: string) => { setOn((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); w.setErr(""); };
  return (
    <Win title={t("move")} sub={t("moveS")} onClose={onClose} busy={w.busy} err={w.err} save={f.t("sg.moveN", { n: on.length })} width={600} onSubmit={() => (on.length ? w.run({}) : w.setErr(t("eOne")))}>
      <ul>{rows.map((x) => <li key={x.id} className="flex items-start gap-3.5 border-t border-[#edf1f3] py-3 pl-0.5 first:border-t-0 first:pt-0"><span className="mt-0.5"><TickBox on={on.includes(x.id)} label={x.title} onClick={() => flip(x.id)} /></span><button type="button" tabIndex={-1} onClick={() => flip(x.id)} className="min-w-0 flex-1 text-left"><span className="block break-words text-[14px] font-medium">{x.title}</span><span className={`block ${sSub}`}>{t(`sev.${x.sev}`)} · {f.short(x.due)}</span></button></li>)}</ul>
    </Win>);
}

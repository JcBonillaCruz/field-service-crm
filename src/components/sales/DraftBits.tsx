"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { DraftKind, DraftRow, FormDraft, deleteDraft, localDraft, sendLocalDrafts } from "@/lib/form-drafts";

// Paso G.1 · Abre el formulario con lo más nuevo: lo que trae la base o lo que se quedó en el aparato sin señal
export function DraftGate({ companyId, kind, docId, draft, fresh, children }: { companyId: string; kind: DraftKind; docId: string | null; draft: FormDraft | null; fresh: boolean; children: (d: FormDraft | null) => React.ReactNode }) {
  const [d, setD] = useState(draft);
  useEffect(() => {
    const l = localDraft(companyId, kind, docId);
    // Un documento nuevo que se abre para otra cosa (clonar, desde una visita…) no se pisa con el borrador
    if (l && (docId || fresh || l.id === draft?.id) && (!draft || (l.id === draft.id && l.at > draft.at))) setD(l);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div key={d ? `${d.id}${d.at}` : "0"} className="contents">{children(d)}</div>;
}
export function SavedMark({ at }: { at: Date | null }) {
  const t = useTranslations("drafts");
  const tag = intlTag(useLocale());
  return at ? <span role="status" className="whitespace-nowrap text-[12.5px] text-slate-600">{t("saved", { time: at.toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" }) })}</span> : null;
}
export function ResumeBar({ editing, onDiscard }: { editing: boolean; onDiscard: () => Promise<void> }) {
  const t = useTranslations("drafts");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 bg-[#f4f7fa] px-5 py-2.5 text-[14px] text-[#0b1f3a] sm:px-8"><span className="min-w-0 flex-1 basis-56">{editing ? t("resumeEdit") : t("resume")}</span>
      <button type="button" disabled={busy} onClick={async () => { if (!(await askConfirm({ title: t("discardQ"), confirmLabel: t("discard"), tone: "danger" }))) return; setBusy(true); await onDiscard(); }} className="h-9 text-[14px] font-semibold text-[#b4123c] hover:underline">{t("discard")}</button></div>
  );
}
// Arriba de la lista: lo que se quedó a medias
export function Unfinished({ companyId, module }: { companyId: string; module: "quotes" | "invoices" }) {
  const t = useTranslations("drafts");
  const tag = intlTag(useLocale());
  const base = `/dashboard/${module}`, here = usePathname() === base;
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [all, setAll] = useState(false);
  const load = useCallback(async () => {
    const { data } = await createClient().from("form_drafts").select("id, kind, title, total, updated_at, user_name").eq("company_id", companyId).is("doc_id", null)
      .in("kind", module === "quotes" ? ["quote", "staged"] : ["invoice"]).order("updated_at", { ascending: false }).limit(30);
    if (data) setRows(data as DraftRow[]);
  }, [companyId, module]);
  useEffect(() => {
    if (!here) return;
    let on = true;
    // Al salir del formulario el último guardado puede ir en camino: se pregunta otra vez poco después
    load(); const again = setTimeout(load, 1500);
    sendLocalDrafts(companyId).then((x) => { if (x && on) load(); });
    return () => { on = false; clearTimeout(again); };
  }, [here, load, companyId]);
  async function remove(r: DraftRow) {
    if (!(await askConfirm({ title: t("deleteQ", { name: r.title || t("noCustomer") }), confirmLabel: t("discard"), tone: "danger" }))) return;
    if (await deleteDraft(r.id)) setRows((l) => l.filter((x) => x.id !== r.id));
  }
  if (!here || !rows.length) return null;
  return (
    <section aria-label={t("title")} className="shrink-0 border-b border-slate-200 bg-[#f4f7fa] px-4 py-3 sm:px-6">
      <h2 className="mb-1.5 text-[14px] font-bold text-[#0b1f3a]">{t("title")}</h2>
      <ul className="grid gap-1.5">{rows.slice(0, all ? 30 : 3).map((r) => (
        <li key={r.id} className="flex items-center gap-2 rounded-xl border border-[#d5dde6] bg-white py-1.5 pl-3.5 pr-1.5">
          <Link prefetch={false} href={`${base}/new?draft=${r.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-1"><span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{r.title || t("noCustomer")}</b><span className="block truncate text-[12.5px] text-slate-600">{new Date(r.updated_at).toLocaleString(tag, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{r.user_name ? ` · ${r.user_name}` : ""}</span></span>
            <span className="shrink-0 text-right"><b className="block text-[14.5px] font-bold tabular-nums text-[#0b1f3a]">${Number(r.total).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b><span className="block text-[13px] font-semibold text-[#0b1f3a] underline">{t("continue")}</span></span></Link>
          <button type="button" onClick={() => remove(r)} aria-label={t("deleteQ", { name: r.title || t("noCustomer") })} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-[#fff1f2] hover:text-[#b4123c]"><svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg></button>
        </li>))}</ul>
      {rows.length > 3 && !all && <button type="button" onClick={() => setAll(true)} className="mt-1 h-9 text-[13.5px] font-semibold text-[#0b1f3a] underline">{t("more", { n: rows.length - 3 })}</button>}
    </section>
  );
}

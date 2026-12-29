"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { useSalesTx } from "@/i18n/useSalesTx";
import { onLive } from "@/lib/live";
import { LEAD_PHOTO_BUCKET, leadAddress } from "@/lib/booking";
import { DocKind, SalesDoc, docStatus } from "@/lib/sales";
import type { Activity, Comment, SalesFile } from "@/lib/sales";
import { logActivity } from "@/lib/sales-client";
import { StatusPill, Toast } from "@/components/sales/SalesBits";
import UploadChoices from "@/components/ui/UploadChoices";
import SelectMenu from "@/components/ui/SelectMenu";
import { inputClass } from "@/components/customers/ui";
import { ActionIcon, SourceBadge, useRequested } from "@/components/jobs/leads/LeadKit";
import { LOST_WHY, PROSPECT_STAGES, Prospect, ProspectQuote, ProspectStage } from "@/lib/prospects";
import { ProspectPop } from "@/components/prospects/ProspectForm";
import ConvertDialog from "@/components/prospects/ConvertDialog";
import { ProspectArt, StagePill, mapsUrl } from "@/components/prospects/ProspectBits";

const card = "rounded-2xl border border-slate-200 bg-white p-5";
const h2 = "text-[15px] font-semibold text-[#0b1f3a]";
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(9, 0, 0, 0); return localInput(d.toISOString()); };

// Paso P.2 · Ficha del prospecto: datos, seguimiento, cotizaciones, notas, archivos e historial
export default function ProspectFile({ p, quotes, notes, files, activity, actor, canDelete }: {
  p: Prospect; quotes: ProspectQuote[]; notes: Comment[]; files: SalesFile[]; activity: Activity[]; actor: string; canDelete: boolean;
}) {
  const t = useTranslations("prospects");
  const tb = useTranslations("booking");
  const es = useLocale() === "es";
  const sx = useSalesTx();
  const router = useRouter();
  const requested = useRequested();
  const [edit, setEdit] = useState(false);
  const [conv, setConv] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [when, setWhen] = useState(localInput(p.follow_up_at));
  const [whenNote, setWhenNote] = useState(p.follow_up_note ?? "");
  const [photos, setPhotos] = useState<string[]>([]);
  const sb = createClient();
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2600); };
  const done = p.stage === "converted";
  useEffect(() => { setWhen(localInput(p.follow_up_at)); setWhenNote(p.follow_up_note ?? ""); }, [p.follow_up_at, p.follow_up_note]);
  useEffect(() => { let tm: ReturnType<typeof setTimeout>; const off = onLive(["leads", "sales_docs"], () => { clearTimeout(tm); tm = setTimeout(() => router.refresh(), 600); }); return () => { clearTimeout(tm); off(); }; }, [router]);
  useEffect(() => {
    if (!p.photos?.length) return;
    createClient().storage.from(LEAD_PHOTO_BUCKET).createSignedUrls(p.photos, 3600).then(({ data }) => setPhotos((data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[]));
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function patch(v: Record<string, unknown>, msg: string, log?: string) {
    setBusy(true);
    const { error } = await sb.from("leads").update(v).eq("id", p.id);
    if (!error && log) await logActivity(p.company_id, "lead" as DocKind, p.id, log, actor);
    setBusy(false);
    flash(error ? t("eSave") : msg); router.refresh();
  }
  function setStage(s: ProspectStage) {
    if (s === p.stage) return;
    if (s === "converted") return setConv(true);
    if (s === "lost") return setLost("");
    patch({ stage: s }, t("saved"), `Stage: ${s}`);
  }
  async function saveFollow() {
    const at = when ? new Date(when) : null;
    if (at && Number.isNaN(at.getTime())) return;
    await patch({ follow_up_at: at?.toISOString() ?? null, follow_up_note: whenNote.trim() || null, ...(at && !["accepted", "lost"].includes(p.stage) ? { stage: "follow_up" } : {}) }, t("saved"), at ? "Follow-up scheduled" : "Follow-up removed");
  }
  async function addNote() {
    if (!note.trim()) return;
    setBusy(true);
    const { error } = await sb.from("sales_comments").insert({ company_id: p.company_id, entity: "lead", entity_id: p.id, body: note.trim(), author_name: actor });
    setBusy(false);
    if (error) return flash(t("eSave"));
    setNote(""); router.refresh();
  }
  async function upload(list: FileList | null) {
    const arr = Array.from(list ?? []);
    if (!arr.length) return;
    if (arr.some((f) => f.size > 10 * 1024 * 1024)) return flash(t("eFile"));
    setBusy(true); let bad = false;
    for (const f of arr) {
      const path = `${p.company_id}/${p.id}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
      const { error } = await sb.storage.from("sales-attachments").upload(path, f);
      const r = error ? { error } : await sb.from("sales_files").insert({ company_id: p.company_id, entity: "lead", entity_id: p.id, name: f.name, path, size: f.size, mime: f.type });
      if (r.error) bad = true;
    }
    setBusy(false); flash(bad ? t("eSave") : t("saved")); router.refresh();
  }
  async function openFile(f: SalesFile) { const { data } = await sb.storage.from("sales-attachments").createSignedUrl(f.path, 120); if (data?.signedUrl) window.open(data.signedUrl, "_blank"); }
  async function removeFile(f: SalesFile) {
    if (!(await askConfirm({ title: t("delFile", { name: f.name }), message: t("delMsg"), confirmLabel: t("delete") }))) return;
    await sb.storage.from("sales-attachments").remove([f.path]); await sb.from("sales_files").delete().eq("id", f.id); router.refresh();
  }
  async function remove() {
    if (!(await askConfirm({ title: t("delQ", { name: p.name }), message: t("delQMsg", { n: quotes.length }), confirmLabel: t("delete") }))) return;
    const { error } = await sb.from("leads").delete().eq("id", p.id);
    if (error) return flash(t("eSave"));
    router.replace("/dashboard/prospects"); router.refresh();
  }
  const act = (m: string) => {
    const s = /^Stage: (\w+)$/.exec(m); if (s) return t("a.stage", { s: t.has(`st.${s[1]}` as never) ? t(`st.${s[1]}` as never) : s[1] });
    const l = /^Not hired: (.+)$/.exec(m); if (l) return t("a.lost", { why: l[1] });
    const q = /^Quote (\S+) (created|draft|sent|viewed|accepted|declined|invoiced|paid)$/.exec(m); if (q) return t(`a.q_${q[2]}` as never, { n: q[1] } as never);
    const fix: Record<string, string> = { "Prospect created": "created", "Converted to customer": "converted", "Follow-up scheduled": "follow", "Follow-up removed": "unfollow", "Follow-up done": "followDone" };
    return fix[m] ? t(`a.${fix[m]}` as never) : m;
  };
  const digits = (p.phone ?? "").replace(/\D/g, ""), tel = digits.length === 10 ? `+1${digits}` : `+${digits}`;
  const addr = leadAddress(p);
  const quick = "group flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[13.5px] font-semibold text-[#0b1f3a] transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md";
  const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-2 text-[14px]"><dt className="text-slate-500">{k}</dt><dd className="min-w-0 break-words text-[#0b1f3a]">{children}</dd></div>;
  const none = <span className="text-slate-400">{t("notAdded")}</span>;
  return (
    <div className="px-4 pb-24 pt-4 lg:px-8 lg:pb-10 lg:pt-6">
      <Link prefetch={false} href="/dashboard/prospects" className="text-[13.5px] font-medium text-[#0f766e] hover:underline">← {t("title")}</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3"><ProspectArt />
          <div className="min-w-0"><h1 className="truncate text-[20px] font-semibold tracking-tight text-[#0b1f3a] lg:text-2xl">{p.name}</h1>
            <p className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500"><StagePill s={p.stage} />{p.source === "manual" ? t("byHand") : <SourceBadge source={p.source} />}</p></div></div>
        <div className="flex flex-wrap items-center gap-2">
          {!done && <div className="w-[215px]"><SelectMenu value={p.stage} ariaLabel={t("stage")} options={PROSPECT_STAGES.map((s) => ({ value: s, label: t(`st.${s}`) }))} onChange={(v) => setStage(v as ProspectStage)} /></div>}
          <Link prefetch={false} href={`/dashboard/quotes/new?customer=${done && p.customer_id ? p.customer_id : `lead:${p.id}`}`} className="flex min-h-[42px] items-center rounded-xl border border-[#0f766e] px-4 text-[14px] font-semibold text-[#0f766e] transition-colors hover:bg-[#f3fbf8]">{t("makeQuote")}</Link>
          {done ? (p.customer_id && <Link prefetch={false} href={`/dashboard/customers/${p.customer_id}`} className="flex min-h-[42px] items-center rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d]">{t("openCustomer")}</Link>)
            : <button type="button" onClick={() => setConv(true)} className="min-h-[42px] rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d]">{t("convert")}</button>}
        </div>
      </div>
      {p.stage === "accepted" && <div className="mt-4 rounded-xl bg-[#ecfdf5] px-4 py-3 text-[14px] text-[#065f46]">{t("acceptedBar")}</div>}
      {p.stage === "lost" && p.discard_reason && <div className="mt-4 rounded-xl bg-slate-100 px-4 py-3 text-[14px] text-slate-600">{t("a.lost", { why: p.discard_reason })}</div>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className={card}>
            <div className="flex items-center justify-between"><h2 className={h2}>{t("contact")}</h2>{!done && <button type="button" onClick={() => setEdit(true)} className="text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("editShort")}</button>}</div>
            {(digits || p.email) && <div className="mt-3 flex gap-2">
              {digits && <a href={`tel:${tel}`} className={quick}><ActionIcon kind="call" />{t("call")}</a>}
              {digits && <a href={`sms:${tel}`} className={quick}><ActionIcon kind="text" />{t("text")}</a>}
            </div>}
            <dl className="mt-2 divide-y divide-slate-100">
              <Row k={t("phone")}>{p.phone ?? none}</Row>
              <Row k={t("email")}>{p.email ? <a href={`mailto:${p.email}`} className="text-[#0f766e] hover:underline">{p.email}</a> : none}</Row>
              <Row k={t("address")}>{addr ? <a href={mapsUrl(addr)} target="_blank" rel="noreferrer" className="hover:underline">{addr}</a> : none}</Row>
              <Row k={t("service")}>{p.service ?? none}</Row>
              {p.preferred_start && <Row k={t("wants")}>{requested(p)}</Row>}
              {p.note && <Row k={t("note")}><span className="whitespace-pre-line">{p.note}</span></Row>}
              <Row k={t("createdAt")}>{sx.fmtDT(p.created_at)}{p.created_by_name ? ` · ${p.created_by_name}` : ""}</Row>
              <Row k={t("lastAct")}>{sx.fmtDT(p.last_activity_at)}</Row>
            </dl>
            {photos.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt={tb.has("photo" as never) ? tb("photo" as never) : ""} className="h-20 w-20 rounded-xl object-cover ring-1 ring-slate-200" /></a>)}</div>}
          </section>

          {!done && <section className={card}>
            <h2 className={h2}>{t("follow")}</h2><p className="text-[13px] text-slate-500">{t("followHint")}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">{([["d1", 1], ["d3", 3], ["d7", 7]] as const).map(([k, n]) => <button key={k} type="button" onClick={() => setWhen(inDays(n))} className="min-h-[36px] rounded-full border border-slate-200 px-3.5 text-[13px] font-semibold text-slate-600 hover:border-[#0f766e] hover:text-[#0f766e]">{t(k)}</button>)}</div>
            <input type="datetime-local" aria-label={t("followWhen")} value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputClass} mt-2.5`} />
            <input value={whenNote} maxLength={300} aria-label={t("followNote")} placeholder={t("followNote")} onChange={(e) => setWhenNote(e.target.value)} className={`${inputClass} mt-2`} />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy || (!when && !p.follow_up_at)} onClick={saveFollow} className="min-h-[40px] rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-50">{t("saveFollow")}</button>
              {p.follow_up_at && <button type="button" disabled={busy} onClick={() => patch({ follow_up_at: null, follow_up_note: null }, t("saved"), "Follow-up done")} className="min-h-[40px] rounded-xl border border-[#0f766e] px-4 text-[14px] font-semibold text-[#0f766e] hover:bg-[#f3fbf8]">{t("followDone")}</button>}
            </div>
          </section>}
        </div>

        <div className="space-y-5">
          <section className={card}>
            <h2 className={h2}>{t("quotes")}</h2>
            {quotes.length === 0 ? <p className="mt-2 text-[14px] text-slate-500">{t("noQuotesYet")}</p> : <ul className="mt-2 divide-y divide-slate-100">
              {quotes.map((q) => <li key={q.id}><Link prefetch={false} href={`/dashboard/quotes/${q.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-[#f6fbfa]">
                <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{q.number}{q.subject ? ` · ${q.subject}` : ""}</span><span className="block text-[12.5px] text-slate-500">{sx.fmtD(q.doc_date)}</span></span>
                <StatusPill s={docStatus({ ...q, kind: "quote", due_date: null, amount_paid: 0, written_off: 0 } as unknown as SalesDoc)} small /><span className="w-24 text-right text-[14.5px] font-semibold tabular-nums text-[#0b1f3a]">{sx.money(Number(q.total))}</span></Link></li>)}
            </ul>}
          </section>
          <section className={card}>
            <h2 className={h2}>{t("notes")}</h2>
            <textarea rows={2} value={note} maxLength={4000} aria-label={t("noteNew")} placeholder={t("noteNew")} onChange={(e) => setNote(e.target.value)} className={`${inputClass} mt-2.5`} />
            {note.trim() && <button type="button" onClick={addNote} disabled={busy} className="mt-2 min-h-[40px] rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-60">{t("addNote")}</button>}
            <ul className="mt-2 divide-y divide-slate-100">{notes.map((n) => <li key={n.id} className="py-2.5"><p className="whitespace-pre-line text-[14.5px] text-[#0b1f3a]">{n.body}</p><p className="mt-0.5 text-[12.5px] text-slate-500">{n.author_name} · {sx.fmtDT(n.created_at)}</p></li>)}</ul>
          </section>
          <section className={card}>
            <h2 className={h2}>{t("files")}</h2>
            <ul className="mt-1 divide-y divide-slate-100">{files.map((f) => <li key={f.id} className="flex items-center gap-3 py-2"><button type="button" onClick={() => openFile(f)} className="min-w-0 flex-1 truncate text-left text-[14px] font-medium text-[#0f766e] hover:underline">{f.name}</button><button type="button" onClick={() => removeFile(f)} className="min-h-[36px] px-2 text-[13px] text-slate-400 hover:text-red-600">{t("delete")}</button></li>)}</ul>
            <div className="mt-2.5"><UploadChoices compact disabled={busy} onFiles={upload} /></div>
          </section>
          <section className={card}>
            <h2 className={h2}>{t("history")}</h2>
            <ul className="mt-2 space-y-2.5">{activity.map((a) => <li key={a.id} className="flex gap-3 text-[14px]"><span className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-[#14a39a]" /><span className="min-w-0"><span className="text-[#0b1f3a]">{act(a.message)}</span><span className="block text-[12.5px] text-slate-500">{sx.fmtDT(a.created_at)}{a.actor_name ? ` · ${a.actor_name === "Customer" ? (es ? "El prospecto" : "The prospect") : a.actor_name}` : ""}</span></span></li>)}</ul>
          </section>
          {canDelete && !done && <button type="button" onClick={remove} className="text-[13.5px] font-medium text-slate-400 hover:text-red-600">{t("delProspect")}</button>}
        </div>
      </div>

      {lost !== null && (
        <div className="fixed inset-0 z-[96] flex items-center justify-center bg-[#0b1f3a]/70 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setLost(null); }}>
          <div role="dialog" aria-modal className="w-full max-w-[420px] rounded-[22px] bg-white p-6 shadow-[0_30px_80px_rgba(0,0,0,0.35)] animate-[bp-pop-in_0.2s_ease-out]">
            <h2 className="text-[17px] font-semibold text-[#0b1f3a]">{t("lostQ")}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">{LOST_WHY.map((w) => <button key={w} type="button" onClick={() => setLost(w)} aria-pressed={lost === w} className={`min-h-[44px] rounded-xl border px-3 text-left text-[13.5px] font-medium ${lost === w ? "border-[#0f766e] bg-[#f3fbf8] text-[#0f766e]" : "border-slate-200 text-slate-700 hover:border-slate-300"}`}>{t(`why.${w}`)}</button>)}</div>
            <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setLost(null)} className="min-h-[44px] rounded-xl px-4 text-[14.5px] text-slate-500 hover:bg-slate-50">{t("cancel")}</button>
              <button type="button" disabled={!lost || busy} onClick={async () => { const why = t(`why.${lost}` as never); setLost(null); await patch({ stage: "lost", discard_reason: why, follow_up_at: null }, t("saved"), `Not hired: ${why}`); }} className="min-h-[44px] rounded-xl bg-[#0b1f3a] px-5 text-[14.5px] font-semibold text-white disabled:opacity-50">{t("save")}</button></div>
          </div>
        </div>
      )}
      {edit && <ProspectPop companyId={p.company_id} prospect={p} onCancel={() => setEdit(false)} onSaved={() => { setEdit(false); flash(t("saved")); router.refresh(); }} />}
      {conv && <ConvertDialog leadId={p.id} name={p.name} onClose={() => setConv(false)} onDone={(id) => { setConv(false); router.push(`/dashboard/customers/${id}`); router.refresh(); }} />}
      <Toast text={toast} />
    </div>
  );
}

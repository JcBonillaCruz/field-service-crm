"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { Toast } from "@/components/sales/SalesBits";
import { useTranslations } from "next-intl";
import { money } from "@/lib/finance-period";
import { projectCode, shortDay, todayStr } from "@/lib/construction-projects";
import { SUB_TONE, Sub, TRADES, VENDOR_COLS, Vendor, normalizeVendor, r2, subState } from "@/lib/construction-costs";
import SelectMenu from "@/components/ui/SelectMenu";
import { OutlineTag } from "@/components/AppIcons";
import { Icon, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.7 · Subcontratistas de todas las obras (solo dueño y manager)
//   Quién está atrasado, cuánto te cobran, cuánto ya les pagaste y la ganancia que te deja cada uno.
//   Cada renglón abre la obra en su sección de subcontratistas (ahí se editan y se registran los pagos).
// =====================================================================

export type SubRow = Sub & { paid: number; projectName: string; projectNumber: number; projectStatus: string };
const FILTERS = ["open", "late", "run", "wait", "done", "all"] as const;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

type VDraft = Omit<Vendor, "id"> & { id: string | null };

export default function SubsList({ rows, vendors: vendors0 = [], companyId, needsSql }: { rows: SubRow[]; vendors?: Vendor[]; companyId: string; needsSql: boolean }) {
  const t = useTranslations("ccost");
  const router = useRouter();
  const tradeText = (k: string) => (k ? (t.has(`trades.${k}`) ? t(`trades.${k}`) : k) : "");
  // ---------- Paso C.7b: tu lista de subcontratistas ----------
  const [vendors, setVendors] = useState(vendors0);
  useEffect(() => setVendors(vendors0), [vendors0]);
  const [vd, setVd] = useState<VDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (msg) { const tm = setTimeout(() => setMsg(""), 3000); return () => clearTimeout(tm); } }, [msg]);
  const [vq, setVq] = useState("");
  const [vTrade, setVTrade] = useState("");
  const vStats = useMemo(() => {
    const m = new Map<string, { jobs: number; paid: number }>();
    rows.forEach((r) => { if (!r.vendor_id) return; const x = m.get(r.vendor_id) ?? { jobs: 0, paid: 0 }; m.set(r.vendor_id, { jobs: x.jobs + 1, paid: r2(x.paid + r.paid) }); });
    return m;
  }, [rows]);
  const vList = vendors.filter((v) => (!vTrade || v.trade === vTrade) && (!vq.trim() || fold(`${v.name} ${tradeText(v.trade)} ${v.phone}`).includes(fold(vq.trim()))));
  async function saveVendor() {
    if (!vd) return;
    if (!vd.name.trim()) { setMsg(t("errName")); return; }
    setBusy(true);
    const sb = createClient();
    const row = { name: vd.name.trim(), trade: vd.trade || null, phone: vd.phone.trim() || null, email: vd.email.trim() || null, notes: vd.notes.trim() || null };
    const res = vd.id ? await sb.from("construction_vendors").update(row).eq("id", vd.id).select(VENDOR_COLS).single()
      : await sb.from("construction_vendors").insert({ ...row, company_id: companyId }).select(VENDOR_COLS).single();
    if (res.error || !res.data) { setBusy(false); setMsg(res.error?.code === "23505" ? t("errDupName") : t("err")); return; }
    const v = normalizeVendor(res.data as Record<string, unknown>);
    if (vd.id) {
      // Lo que cambies aquí se pasa a sus trabajos en las obras y a sus pagos en Gastos
      await sb.from("construction_subcontracts").update({ name: v.name, trade: v.trade || null, phone: v.phone || null, email: v.email || null }).eq("vendor_id", v.id);
      const ids = rows.filter((r) => r.vendor_id === v.id).map((r) => r.id);
      if (ids.length) await sb.from("expenses").update({ vendor: v.name }).in("subcontract_id", ids);
    }
    setBusy(false);
    setVendors((l) => [...l.filter((x) => x.id !== v.id), v].sort((a, b) => a.name.localeCompare(b.name)));
    setVd(null); setMsg(t("vendorSaved")); router.refresh();
  }
  async function delVendor() {
    if (!vd?.id) return;
    if (!(await confirmDelete({ title: t("delVendorQ", { name: vd.name }), message: t("delVendorMsg"), download: { filename: vd.name, data: vd } }))) return;
    const { error } = await createClient().from("construction_vendors").delete().eq("id", vd.id);
    if (error) { setMsg(t("err")); return; }
    setVendors((l) => l.filter((x) => x.id !== vd.id)); setVd(null); router.refresh();
  }
  const today = todayStr();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("open");
  const all = useMemo(() => rows.map((s) => ({ s, st: subState(s, today) })), [rows, today]);
  const list = all.filter(({ s, st }) => {
    const open = s.projectStatus === "active" || s.projectStatus === "paused";
    if (filter === "open" && !(open && s.status !== "done")) return false;
    if (filter === "late" && st.key !== "late") return false;
    if (filter === "run" && s.status !== "run") return false;
    if (filter === "wait" && s.status !== "wait") return false;
    if (filter === "done" && s.status !== "done") return false;
    const k = fold(q.trim());
    return !k || fold(`${s.name} ${tradeText(s.trade)} ${s.projectName} ${s.quote_ref} ${s.invoice_ref}`).includes(k);
  }).sort((a, b) => (a.st.key === "late" ? 0 : 1) - (b.st.key === "late" ? 0 : 1) || b.st.days - a.st.days);
  const tot = list.reduce((a, { s }) => ({ cost: a.cost + s.cost, paid: a.paid + s.paid, price: a.price + s.price }), { cost: 0, paid: 0, price: 0 });
  const lateN = all.filter((x) => x.st.key === "late").length;

  if (needsSql) return <section className="px-5 py-10 text-center text-[14px] text-slate-500">{t("needsSql")}</section>;

  return (
    <section className="px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("listTitle")}</h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("listSub")}</p>
        </div>
        <button type="button" className={btnPri} onClick={() => setVd({ id: null, name: "", trade: "", phone: "", email: "", notes: "" })}><Icon d="M12 5v14M5 12h14" />{t("addSub")}</button>
      </div>

      {/* Paso C.7b: tu lista (se crean una vez y se escogen en cada proyecto) */}
      <div className={`${card} mt-4 px-4 py-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("vendorsTitle")}</h2><p className="text-[12px] text-[#5b6b80]">{t("vendorsHint")}</p></div>
          {vendors.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <input value={vq} onChange={(e) => setVq(e.target.value)} placeholder={t("vendorSearch")} className={`${fld} h-9 w-44 text-[13px]`} />
              <div className="w-44"><SelectMenu size="sm" value={vTrade} onChange={setVTrade} ariaLabel={t("trade")} options={[{ value: "", label: t("allTrades") }, ...TRADES.map((k) => ({ value: k, label: t(`trades.${k}`) }))]} /></div>
            </div>
          )}
        </div>
        {vd && (
          <div className="mt-3 grid gap-3 rounded-2xl border-2 border-[#14a39a] bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("subName")}</span><input className={fld} value={vd.name} placeholder={t("subNamePh")} onChange={(e) => setVd({ ...vd, name: e.target.value })} /></label>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("trade")}</span><SelectMenu value={vd.trade} onChange={(v) => setVd({ ...vd, trade: v })} ariaLabel={t("trade")} placeholder={t("tradePick")} options={TRADES.map((k) => ({ value: k, label: t(`trades.${k}`) }))} /></div>
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("phone")}</span><input className={fld} inputMode="tel" value={vd.phone} onChange={(e) => setVd({ ...vd, phone: e.target.value })} /></label>
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("email")}</span><input className={fld} type="email" value={vd.email} onChange={(e) => setVd({ ...vd, email: e.target.value })} /></label>
            <label className="min-w-0 sm:col-span-2 xl:col-span-4"><span className={`${lbl} mb-1 block`}>{t("note")}</span><input className={fld} value={vd.notes} onChange={(e) => setVd({ ...vd, notes: e.target.value })} /></label>
            <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2 xl:col-span-4">
              {vd.id && <button type="button" onClick={delVendor} className="mr-auto text-[12.5px] font-semibold text-slate-400 hover:text-[#be123c]">{t("delete")}</button>}
              <button type="button" className={btn} onClick={() => setVd(null)}>{t("cancel")}</button>
              <button type="button" className={btnPri} disabled={busy} onClick={saveVendor}>{busy ? t("saving") : vd.id ? t("save") : t("createSub")}</button>
            </div>
          </div>
        )}
        {vendors.length === 0 && !vd && <p className="mt-3 rounded-xl bg-[#f6f9fa] px-3 py-3 text-[12.5px] text-[#5b6b80]">{t("vendorsEmpty")}</p>}
        {vList.map((v) => {
          const st = vStats.get(v.id);
          return (
            <button key={v.id} type="button" onClick={() => setVd(vd?.id === v.id ? null : { ...v })}
              className={`grid w-full grid-cols-2 items-center gap-x-3 gap-y-1 border-t border-[#eef2f4] px-1 py-2.5 text-left text-[13px] transition-colors hover:bg-[#f3fbf8] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_110px] ${vd?.id === v.id ? "bg-[#f3fbf8]" : ""}`}>
              <span className="col-span-2 min-w-0 sm:col-span-1"><b className="text-[#0b1f3a]">{v.name}</b>{v.email && <span className="block truncate text-[11.5px] text-[#94a3b8]">{v.email}</span>}</span>
              <span>{v.trade ? <OutlineTag tone="teal">{tradeText(v.trade)}</OutlineTag> : <span className="text-[#94a3b8]">—</span>}</span>
              <span className="text-[#3b4c63]">{v.phone || "—"}</span>
              <span className="text-right text-[12px] text-[#5b6b80]">{st ? <>{t("vendorJobs", { n: st.jobs })} · <b className="text-[#be123c]">{money(st.paid)}</b></> : t("vendorNoJobs")}</span>
            </button>
          );
        })}
      </div>

      <h2 className="mt-5 text-[15px] font-bold text-[#0b1f3a]">{t("onJobsTitle")}</h2>
      {rows.length === 0 ? (
        <div className={`${card} mt-4 px-5 py-8 text-center`}>
          <p className="text-[14px] font-bold text-[#0b1f3a]">{t("onJobsEmpty")}</p>
          <p className="mt-1 text-[13px] text-[#5b6b80]">{t("listEmptyHint")}</p>
          <Link prefetch={false} href="/dashboard/construction/projects" className="mt-3 inline-block text-[13px] font-bold text-[#0f766e] hover:underline">{t("goProjects")}</Link>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-[#0f766e] sm:max-w-sm">
              <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" className="h-4 w-4 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("listSearch")} className="w-full bg-transparent text-[14px] outline-none" />
            </div>
            <div className="w-52"><SelectMenu value={filter} onChange={setFilter} ariaLabel={t("colStatus")}
              options={FILTERS.map((v) => ({ value: v, label: v === "late" ? `${t("f.late")} (${lateN})` : t(`f.${v}`) }))} /></div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3 lg:grid-cols-4">
            <div><div className={lbl}>{t("colCost")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(r2(tot.cost))}</div></div>
            <div><div className={lbl}>{t("alreadyPaid")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(r2(tot.paid))}</div></div>
            <div><div className={lbl}>{t("toPay")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#0b1f3a]">{money(Math.max(0, r2(tot.cost - tot.paid)))}</div></div>
            <div><div className={lbl}>{t("colMargin")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#047857]">{money(r2(tot.price - tot.cost))}</div></div>
          </div>

          <div className={`${card} mt-3 px-4 py-2`}>
            <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_95px_95px_90px] gap-3 py-2 text-[11px] font-bold uppercase text-[#5b6b80] xl:grid">
              <span>{t("colCompany")}</span><span>{t("project")}</span><span>{t("colPaid")}</span><span>{t("colStatus")}</span>
              <span className="text-right">{t("colCost")}</span><span className="text-right">{t("colPrice")}</span><span className="text-right">{t("colMargin")}</span>
            </div>
            {list.length === 0 && <p className="py-6 text-center text-[13px] text-[#5b6b80]">{t("listNone")}</p>}
            {list.map(({ s, st }) => {
              const margin = r2(s.price - s.cost);
              return (
                <Link prefetch={false} key={s.id} href={`/dashboard/construction/projects/${s.project_id}#subs`}
                  className="grid grid-cols-2 items-center gap-x-3 gap-y-1.5 border-t border-[#eef2f4] py-3 text-[13px] text-[#0b1f3a] transition-colors first:border-0 hover:bg-[#f7fbfa] xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_95px_95px_90px]">
                  <span className="col-span-2 min-w-0 xl:col-span-1"><b>{s.name}</b><span className="block truncate text-[11.5px] text-[#5b6b80]">{[tradeText(s.trade), s.quote_ref && t("quoteShort", { n: s.quote_ref }), s.invoice_ref && t("invShort", { n: s.invoice_ref })].filter(Boolean).join(" · ") || "—"}</span></span>
                  <span className="col-span-2 min-w-0 truncate xl:col-span-1">{s.projectName}<span className="block text-[11.5px] text-[#5b6b80]">{projectCode(s.projectNumber)}{s.due_date ? ` · ${t("dueShort", { d: shortDay(s.due_date) })}` : ""}</span></span>
                  <span><b className="tabular-nums text-[#be123c]">{money(s.paid)}</b>{s.cost > 0 && <span className="text-[11px] text-[#94a3b8]"> / {money(s.cost)}</span>}</span>
                  <span><OutlineTag tone={SUB_TONE[st.key]}>{t(`state.${st.key}`, { n: st.days })}</OutlineTag></span>
                  <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colCost")}</span><b className="tabular-nums text-[#be123c]">{money(s.cost)}</b></span>
                  <span className="xl:text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colPrice")}</span><b className="tabular-nums">{money(s.price)}</b></span>
                  <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colMargin")}</span><b className="tabular-nums" style={{ color: margin >= 0 ? "#047857" : "#be123c" }}>{margin >= 0 ? money(margin) : `−${money(-margin)}`}</b></span>
                </Link>
              );
            })}
          </div>
        </>
      )}
      <Toast text={msg} />
    </section>
  );
}

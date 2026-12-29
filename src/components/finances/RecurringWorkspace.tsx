"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { useTranslations } from "next-intl";
import { r2 } from "@/lib/finance-period";
import { useFinTx } from "@/i18n/useFinTx";
import { FREQUENCIES, Frequency, Recurring, catchUpCount, monthlyOf, needsFinancingSql } from "@/lib/financing";
import { CATEGORIES } from "@/components/expenses/ExpensesWorkspace";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import BillPay from "@/components/finances/BillPay";
import MoveDialog from "@/components/finances/MoveDialog";
import type { MoveTo } from "@/lib/financing";
import { Kpi, card, ghostBtn, tealBtn } from "@/components/finances/FinBits";
import { LeadSourceSelect } from "@/components/customers/LeadSourcePicker";
import type { LeadSource } from "@/lib/lead-sources";
import { MARKETING_CATEGORY } from "@/lib/marketing-roi";

const inputClass = "w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-[15px] placeholder:text-slate-400 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
const catOf = (name: string) => CATEGORIES.find((c) => c.name === name) ?? CATEGORIES[CATEGORIES.length - 1];

// Paso 6.2b: en el idioma de quien lo ve
function useRecTx() {
  const t = useTranslations("recurring");
  const fx = useFinTx();
  const dayLong = (iso: string | null) => {
    if (!iso) return "—";
    const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(fx.tag, { month: "short", day: "numeric", year: "numeric" }).replace(".", "");
  };
  const err = (e: { message?: string; code?: string; hint?: string } | null | undefined) =>
    !e ? "" : needsFinancingSql(e) ? t("eSql") : (e.message ?? "").includes("NO_ACCESS") ? t("eNoAccess") : e.hint && fx.locale === "en" ? e.hint : t("eGeneric");
  return { t, fx, money: fx.money, dayLong, err, freq: (f: Frequency) => t(`f_${f}`), every: (f: Frequency) => t(`e_${f}`) };
}
const COLS = "lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_auto]";

// Finances → Recurring expenses (Paso 5.10d): renta, seguro, software… Se guarda una vez y el gasto se crea solo en su fecha.
// Lo usan los mismos que usan Expenses (dueño, manager y oficina).
export default function RecurringWorkspace({ companyId, actor, today, rows, needsSql, moveTo = [] }: { companyId: string; actor: string; today: string; rows: Recurring[]; needsSql: boolean; moveTo?: MoveTo[] }) {
  const { t, fx, money, dayLong, err, freq } = useRecTx();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Recurring | "new" | null>(null);
  const [pay, setPay] = useState<Recurring | null>(null); // Paso F.1: anotar el pago de uno manual
  const [move, setMove] = useState<Recurring | null>(null);
  const [note, setNote] = useState("");
  const [fail, setFail] = useState("");
  const refresh = (msg: string) => { setForm(null); setPay(null); setMove(null); setNote(msg); setFail(""); start(() => router.refresh()); };
  useEffect(() => { if (!note) return; const k = setTimeout(() => setNote(""), 4000); return () => clearTimeout(k); }, [note]);

  const active = rows.filter((r) => r.is_active);
  const perMonth = r2(active.reduce((a, r) => a + monthlyOf(r), 0));
  const next = [...active].sort((a, b) => a.next_date.localeCompare(b.next_date))[0];

  async function toggle(r: Recurring) {
    // Al reanudar no se crean de golpe los meses en pausa: sigue desde la próxima fecha que viene
    let patch: Partial<Recurring> = { is_active: !r.is_active };
    if (!r.is_active && r.auto_pay !== false && r.next_date < today) {
      let runs = r.runs, nd = r.next_date;
      for (let i = 0; i < 600 && nd < today; i++) { runs += 1; nd = stepDate(r.start_date, r.frequency, runs); }
      patch = { ...patch, runs, next_date: nd };
    }
    const { error } = await createClient().from("recurring_expenses").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) return setFail(err(error));
    refresh(r.is_active ? t("paused") : t("activeAgain"));
  }
  async function remove(r: Recurring) {
    if (!(await confirmDelete({ title: t("delTitle", { name: r.vendor || fx.cat(r.category) }), message: t("delMsg"), download: { filename: `recurring-${r.vendor || r.category}`, data: r } }))) return;
    const { error } = await createClient().from("recurring_expenses").delete().eq("id", r.id);
    if (error) return setFail(err(error));
    refresh(t("deleted"));
  }

  if (form) return <RecurringForm companyId={companyId} actor={actor} today={today} item={form === "new" ? null : form} onCancel={() => setForm(null)} onDone={refresh} />;

  const cell = (label: string, value: React.ReactNode) => (
    <span className="min-w-0"><span className="block text-[11px] font-medium text-slate-400 lg:hidden">{label}</span><span className="block truncate text-[13.5px] tabular-nums text-slate-700">{value}</span></span>
  );
  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#f4f6f8] px-3 pb-24 pt-4 lg:px-6 lg:pb-8 lg:pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[19px] lg:text-[21px] font-semibold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
          <p className="text-[13px] text-slate-500">{t("subtitle")}</p>
        </div>
        {!needsSql && <button type="button" onClick={() => setForm("new")} className={tealBtn}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("newBtn")}
        </button>}
      </div>
      {note && <p role="status" className="mt-3 animate-[bp-fade_0.2s_ease-out] rounded-xl border border-[#b7e4c7] bg-[#f0fbf4] px-4 py-2.5 text-[13.5px] font-medium text-[#15803d]">{note}</p>}
      {fail && <p role="alert" className="mt-3 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-[13.5px] text-[#be123c]">{fail}</p>}

      {needsSql ? (
        <div className={`${card} mt-5 px-5 py-10 text-center`}>
          <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("oneStep")}</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{t.rich("runSql", { b: (c) => <b>{c}</b> })}</p>
        </div>
      ) : (
        <div className={`transition-opacity duration-200 ${pending ? "opacity-60" : ""}`}>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
            <Kpi art="idle" title={t("kFixed")} value={money(perMonth)} hint={t("kFixedHint")} />
            <Kpi art="done" title={t("kActive")} value={String(active.length)} hint={rows.length - active.length ? t("kPaused", { n: rows.length - active.length }) : t("kSplit", { a: active.filter((r) => r.auto_pay !== false).length, m: active.filter((r) => r.auto_pay === false).length })} />
            <div className="col-span-2 xl:col-span-1"><Kpi art="ontime" title={t("kNext")} value={next ? dayLong(next.next_date) : "—"} hint={next ? `${next.vendor || fx.cat(next.category)} · ${money(next.amount)}` : t("kNothing")} /></div>
          </div>
          {rows.length === 0 ? (
            <div className={`${card} mt-4 px-5 py-12 text-center`}>
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("emptyTitle")}</p>
              <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{t("emptyText")}</p>
              <button type="button" onClick={() => setForm("new")} className={`${tealBtn} mt-4`}>{t("addFirst")}</button>
            </div>
          ) : (
            <section className={`${card} mt-4 overflow-hidden`}>
              <div className={`hidden items-center gap-x-3 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 lg:grid ${COLS}`}><span>{t("expense")}</span><span>{t("amount")}</span><span>{t("repeats")}</span><span>{t("nextDate")}</span><span>{t("lastCreated")}</span><span className="w-[21rem]" /></div>
              <ul className="divide-y divide-slate-100">
                {rows.map((r) => { const c = catOf(r.category); return (
                  <li key={r.id} className={`grid grid-cols-2 items-center gap-x-3 gap-y-2.5 px-3.5 py-3 lg:px-5 ${COLS} ${r.is_active ? "" : "bg-slate-50/70"}`}>
                    <span className="col-span-2 flex min-w-0 items-center gap-2.5 lg:col-span-1">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `${c.color}18`, color: c.color, opacity: r.is_active ? 1 : 0.5 }}>
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={c.icon} /></svg></span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{r.vendor || fx.cat(r.category)}{!r.is_active && <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{r.end_date && r.next_date > r.end_date ? t("finished") : t("pausedTag")}</span>}</span>
                        <span className="block truncate text-[12px] text-slate-400">{[t(r.auto_pay === false ? "manualTag" : "autoTag"), r.vendor ? fx.cat(r.category) : null, r.payment_mode ? fx.pay(r.payment_mode) : null, r.notes].filter(Boolean).join(" · ") || "—"}</span>
                      </span>
                    </span>
                    {cell(t("amount"), <b className="font-semibold text-[#0b1f3a]">{money(r.amount)}</b>)}
                    {cell(t("repeats"), freq(r.frequency))}
                    {cell(t("nextDate"), !r.is_active ? "—" : r.auto_pay === false && r.next_date <= today ? <b className="font-semibold text-[#be123c]">{dayLong(r.next_date)}</b> : dayLong(r.next_date))}
                    {cell(t("lastCreated"), r.last_run ? dayLong(r.last_run) : t("notYet"))}
                    <span className="col-span-2 flex items-center gap-1 flex-wrap lg:col-span-1 lg:w-[21rem] lg:flex-nowrap lg:justify-end">
                      {r.is_active && r.auto_pay === false && <button type="button" onClick={() => setPay(r)} className="whitespace-nowrap rounded-lg bg-[#0b1f3a] px-2.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#152b4d]">{t("record")}</button>}
                      {!(r.end_date && r.next_date > r.end_date) && <button type="button" onClick={() => toggle(r)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100">{r.is_active ? t("pause") : t("resume")}</button>}
                      <button type="button" onClick={() => setForm(r)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{t("edit")}</button>
                      {moveTo.length > 0 && <button type="button" onClick={() => setMove(r)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100">{t("move")}</button>}
                      <button type="button" onClick={() => remove(r)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{t("delete")}</button>
                    </span>
                  </li>
                ); })}
              </ul>
            </section>
          )}
          <p className="mt-4 text-[12.5px] leading-relaxed text-slate-500">
            {t.rich("footer", { ex: (c) => <Link prefetch={false} href="/dashboard/expenses" className="font-semibold text-[#0f766e] hover:underline">{c}</Link> })}
          </p>
        </div>
      )}
      {pay && <BillPay bill={{ id: pay.id, kind: "rec", name: pay.vendor || fx.cat(pay.category), category: pay.category, amount: Number(pay.amount), due: pay.next_date, auto: false, owed: null, mode: pay.payment_mode }} today={today} onClose={() => setPay(null)} onDone={refresh} />}
      {move && <MoveDialog kind="recurring" ids={[move.id]} what={`${move.vendor || fx.cat(move.category)} · ${money(move.amount)}`} companies={moveTo} onClose={() => setMove(null)} onDone={refresh} />}
    </div>
  );
}

// La fecha número "runs" contando desde la primera (el día se conserva: 31 → fin de mes cuando no existe)
function stepDate(start: string, f: Frequency, runs: number): string {
  const [y, m, d] = start.split("-").map(Number);
  if (f === "weekly") return new Date(Date.UTC(y, m - 1, d + 7 * runs)).toISOString().slice(0, 10);
  const months = f === "yearly" ? runs * 12 : runs;
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

function RecurringForm({ companyId, actor, today, item, onCancel, onDone }: { companyId: string; actor: string; today: string; item: Recurring | null; onCancel: () => void; onDone: (msg: string) => void }) {
  const { t, fx, money, dayLong, err, freq, every } = useRecTx();
  const [category, setCategory] = useState(item?.category ?? "Rent & Utilities");
  const [vendor, setVendor] = useState(item?.vendor ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [frequency, setFrequency] = useState<Frequency>(item?.frequency ?? "monthly");
  const [date, setDate] = useState(item?.next_date ?? today);
  const [end, setEnd] = useState(item?.end_date ?? "");
  const [mode, setMode] = useState(item?.payment_mode ?? "Bank Transfer");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [auto, setAuto] = useState(item?.auto_pay !== false); // Paso F.1: se descuenta solo / lo pago yo
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Paso 6.16-M: un gasto de Marketing que se repite (agencia SEO, Google Ads…) lleva su fuente de clientes
  const [leadSource, setLeadSource] = useState(item?.lead_source_id ?? "");
  const [sources, setSources] = useState<LeadSource[] | null>(null);
  const isMarketing = category === MARKETING_CATEGORY;
  useEffect(() => {
    if (!isMarketing || sources) return;
    let alive = true;
    createClient().from("lead_sources").select("id, code, name, is_active, position").eq("company_id", companyId).order("position").order("created_at")
      .then(({ data }) => { if (alive) setSources((data ?? []) as LeadSource[]); });
    return () => { alive = false; };
  }, [isMarketing, sources, companyId]);
  // Cambió la fecha o cada cuánto: la cuenta empieza de nuevo desde esa fecha
  const rescheduled = !item || date !== item.next_date || frequency !== item.frequency;
  const back = auto && (rescheduled || item?.auto_pay === false) ? catchUpCount(date, frequency, today, end || null) : 0;

  async function save() {
    const a = r2(Number(amount.replace(/[^0-9.]/g, "")));
    if (!a) return setError(t("eAmount"));
    if (!date) return setError(t("eDate"));
    if (end && end < date) return setError(t("eEnd"));
    setBusy(true); setError("");
    const sb = createClient();
    const base = { category, vendor: vendor.trim() || null, amount: a, payment_mode: mode, notes: notes.trim() || null, frequency, auto_pay: auto, end_date: end || null, updated_at: new Date().toISOString() };
    const sched = rescheduled ? { start_date: date, next_date: date, runs: 0, is_active: true } : {};
    const put = (b: Record<string, unknown>) => item
      ? sb.from("recurring_expenses").update({ ...b, ...sched }).eq("id", item.id)
      : sb.from("recurring_expenses").insert({ ...b, ...sched, company_id: companyId, created_by_name: actor });
    let { error: e } = await put({ ...base, lead_source_id: isMarketing && leadSource ? leadSource : null });
    if (e && /lead_source_id/i.test(e.message ?? "")) ({ error: e } = await put(base)); // sin el SQL 6.16-M se guarda sin la fuente
    if (e) { setBusy(false); return setError(err(e)); }
    // Si ya toca (hoy o una fecha que ya pasó), el gasto se crea de una vez
    await sb.rpc("recurring_expenses_run", { p_company: companyId, p_today: today }).then(() => null, () => null);
    onDone(!auto ? t("savedManual") : back > 0 ? t("savedBack", { n: back }) : t("savedLater"));
  }
  const field = (label: string, hint: string | null, child: React.ReactNode, wide = false) => (
    <div className={wide ? "sm:col-span-2" : ""}><p className="mb-1 text-[12.5px] font-medium text-slate-600">{label}{hint && <span className="font-normal text-slate-400"> · {hint}</span>}</p>{child}</div>
  );
  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-white">
      <div className="border-b border-slate-200 px-4 py-4 lg:px-8">
        <h1 className="text-[20px] font-semibold text-[#0b1f3a]">{item ? t("editTitle") : t("newBtn")}</h1>
        <p className="text-[13px] text-slate-500">{t("formSub2")}</p>
      </div>
      <div className="grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-5 sm:grid-cols-2 lg:px-8">
        {/* Paso F.1: ¿se descuenta solo o lo pagas tú? */}
        <div role="radiogroup" aria-label={t("howPaid")} className="sm:col-span-2">
          <p className="mb-1.5 text-[12.5px] font-medium text-slate-600">{t("howPaid")}</p>
          <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {([[true, t("autoT"), t("autoD")], [false, t("manualT"), t("manualD")]] as const).map(([v, title, text]) => (
              <label key={String(v)} className="flex cursor-pointer items-start gap-2.5">
                <input type="radio" name="bp-auto" checked={auto === v} onChange={() => setAuto(v)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
                <span><span className={`block text-[14px] text-[#0b1f3a] ${auto === v ? "font-semibold" : ""}`}>{title}</span><span className="block text-[12.5px] leading-snug text-slate-500">{text}</span></span>
              </label>
            ))}
          </div>
        </div>
        {field(t("category"), null, <SelectMenu ariaLabel={t("category")} value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c.name, label: fx.cat(c.name) }))} />)}
        {isMarketing && field(t("leadSource"), t("optional"), sources ? (
          <LeadSourceSelect id="rec-lead-source" companyId={companyId} sources={sources} value={leadSource} onChange={setLeadSource}
            onCreated={(s) => setSources((l) => [...(l ?? []), s])} />
        ) : <div className="h-10 animate-pulse rounded-lg bg-slate-100" />)}
        {field(t("paidTo"), t("optional"), <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={t("paidToPh")} aria-label={t("paidTo")} className={inputClass} />)}
        {field(t("amount"), auto ? t("eachTime") : t("about"), <div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">$</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" aria-label={t("amount")} autoFocus={!item} className={`${inputClass} max-w-[11rem] pl-7 font-bold`} /></div>)}
        {field(t("repeats"), null, <SelectMenu ariaLabel={t("repeats")} value={frequency} onChange={(v) => setFrequency(v as Frequency)} options={FREQUENCIES.map((f) => ({ value: f.value, label: freq(f.value) }))} />)}
        {field(item ? t("nextDate") : auto ? t("chargeDate") : t("payDate"), t("dayRepeats"), <DatePicker value={date} onChange={setDate} />)}
        {field(t("endsOn"), t("optional"), <DatePicker value={end} onChange={setEnd} minDate={date || undefined} />)}
        {field(t("paidWith"), null, <SelectMenu ariaLabel={t("paidWith")} value={mode} onChange={setMode} options={fx.payModes} />)}
        {field(t("notes"), t("optional"), <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notesPh")} aria-label={t("notes")} className={inputClass} />)}
        {back > 0 && (
          <p className={`rounded-xl border px-4 py-3 text-[13px] sm:col-span-2 ${back > 1 ? "border-[#fcd38d] bg-[#fffbf3] text-[#92400e]" : "border-[#b7e4c7] bg-[#f0fbf4] text-[#15803d]"}`}>
            {back > 1 ? t("backMany", { n: back, every: every(frequency), date: dayLong(date), total: money(back * r2(Number(amount.replace(/[^0-9.]/g, "")))) })
              : t("backOne")}
          </p>
        )}
      </div>
      <div className="sticky bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:px-8">
        <div className="flex items-center gap-2">
          <button type="button" onClick={save} disabled={busy} className={tealBtn}>{busy ? t("saving") : t("save")}</button>
          <button type="button" onClick={onCancel} disabled={busy} className={ghostBtn}>{t("cancel")}</button>
          {error && <p role="alert" className="min-w-0 text-[13px] text-[#be123c]">{error}</p>}
        </div>
      </div>
    </div>
  );
}

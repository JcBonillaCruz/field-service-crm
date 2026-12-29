"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import { TreeVisitRow, TreeVisitState, VISIT_STATES } from "@/lib/trees";
import SelectMenu from "@/components/ui/SelectMenu";
import { Toast } from "@/components/sales/SalesBits";
import { TreeArt, tCard, tInput, tSub } from "@/components/trees/TreeBits";

// =====================================================================
// Paso M.4a · Trabajos → Visitas para cotizar. La primera hoja llega con la página; el buscador y "Ver más" preguntan a la base.
// =====================================================================
type Page = { rows: TreeVisitRow[]; more: boolean };
const COLOR: Record<TreeVisitState, string> = { todo: "#4b5b70", open: "#a34a10", draft: "#4b5b70", sent: "#1d4ed8", accepted: "#15803d", declined: "#b4123c" };

export default function TreeVisits({ companyId, first }: { companyId: string; first: Page }) {
  const t = useTranslations("trees");
  const tc = useTranslations("common");
  const tag = intlTag(useLocale());
  const router = useRouter();
  const [page, setPage] = useState(first);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"all" | TreeVisitState>("all");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const turn = useRef(0), plain = !q.trim() && state === "all";
  useEffect(() => { if (toast) { const x = setTimeout(() => setToast(""), 2800); return () => clearTimeout(x); } }, [toast]);

  const ask = useCallback(async (offset: number, limit = 50) => {
    const { data, error } = await createClient().rpc("tree_visits_page", { p_company: companyId, p_q: q.trim() || null, p_state: state === "all" ? null : state, p_limit: limit, p_offset: offset });
    return error ? null : (data as Page);
  }, [companyId, q, state]);
  // Vuelve a pedir lo que ya se ve; si llega tarde una respuesta vieja, no pisa a la nueva
  const reload = useCallback(async (size = 50) => {
    const me = ++turn.current, d = await ask(0, Math.min(100, Math.max(50, size)));
    if (me !== turn.current) return;
    if (d) setPage(d); else setToast(t("loadFail"));
  }, [ask, t]);
  useEffect(() => { setPage(first); turn.current++; }, [first]);
  const skip = useRef(true);
  useEffect(() => { if (skip.current) { skip.current = false; return; } const x = setTimeout(() => reload(), 250); return () => clearTimeout(x); }, [q, state]); // eslint-disable-line react-hooks/exhaustive-deps
  useLive(["tree_visits"], () => reload(page.rows.length));
  async function more() {
    setBusy(true);
    const me = ++turn.current, d = await ask(page.rows.length);
    setBusy(false);
    if (me !== turn.current) return;
    if (!d) return setToast(t("loadFail"));
    setPage((p) => ({ more: d.more, rows: [...p.rows, ...d.rows.filter((r) => !p.rows.some((x) => x.id === r.id))] }));
  }
  async function remove(r: TreeVisitRow) {
    if (!(await confirmDelete({ title: t("delQ", { name: r.customer || t("noCustomer") }), message: r.quote_id ? t("delMsgQuoted") : t("delMsg") }))) return;
    const sb = createClient(), store = sb.storage.from("job-photos"), dir = `trees/${companyId}/${r.id}`;
    const { error } = await sb.from("tree_visits").delete().eq("id", r.id);
    if (error) return setToast(tc("cantSave"));
    const { data: files } = await store.list(dir, { limit: 1000 });
    if (files?.length) await store.remove(files.map((f) => `${dir}/${f.name}`));
    setPage((p) => ({ ...p, rows: p.rows.filter((x) => x.id !== r.id) })); setToast(t("deleted")); router.refresh();
  }

  const when = (iso: string) => {
    const d = new Date(iso), mid = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff = Math.round((mid(d) - mid(new Date())) / 864e5);
    const time = d.toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" });
    if (diff === 0) return t("today", { time });
    if (diff === 1) return t("tomorrow", { time });
    if (diff === -1) return t("yesterday");
    const day = d.toLocaleDateString(tag, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
    return diff > 0 ? `${day}, ${time}` : day;
  };
  const trees = (r: TreeVisitRow) => (r.n ? [r.only_stump ? t("nStumps", { n: r.n }) : String(r.n), r.wires ? t("nWires", { n: r.wires }) : ""].filter(Boolean).join(" · ") : "—");
  const badge = (s: TreeVisitState) => <span className="inline-block whitespace-nowrap rounded-lg border px-2 py-px text-[12px] font-semibold" style={{ color: COLOR[s], borderColor: COLOR[s] }}>{t(`state.${s}`)}</span>;
  const money = (r: TreeVisitRow) => (r.n ? `$${Number(r.total).toLocaleString("en-US", { minimumFractionDigits: Number(r.total) % 1 ? 2 : 0, maximumFractionDigits: 2 })}` : "—");
  const place = (r: TreeVisitRow) => [r.street, r.city].filter(Boolean).join(", ");
  const trash = (r: TreeVisitRow) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); remove(r); }} aria-label={t("delOf", { name: r.customer })} className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[#fff1f2] hover:text-[#b4123c]">
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
    </button>
  );
  const th = "border-b border-[#d9e1e9] px-3 py-2.5 text-left text-[12.5px] font-semibold text-[#4b5b70]", td = "border-b border-[#e8edf2] px-3 py-3";
  return (
    <div className="min-h-full px-4 pb-24 pt-5 sm:px-7 lg:pb-8">
      <div className="mb-4 flex items-center gap-3">
        <h1 className="min-w-0 flex-1 text-[20px] font-bold text-[#0b1f3a]">{t("title")}</h1>
        <Link prefetch={false} href="/dashboard/jobs/trees/new" className="flex h-[42px] shrink-0 items-center rounded-[10px] bg-[#0b1f3a] px-4 text-[14px] font-bold text-white transition-colors hover:bg-[#152b4d]">{t("newShort")}</Link>
      </div>
      {(first.rows.length > 0 || !plain) && (
        <div className="mb-3 flex flex-wrap gap-2.5">
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} placeholder={t("search")} className={`${tInput} min-w-0 flex-1 basis-52 sm:max-w-sm`} />
          <div className="w-48 max-sm:flex-1"><SelectMenu value={state} ariaLabel={t("colState")} onChange={(v) => setState(v as typeof state)} options={[{ value: "all", label: t("allStates") }, ...VISIT_STATES.map((s) => ({ value: s, label: t(`state.${s}`) }))]} /></div>
        </div>
      )}
      {!page.rows.length ? (
        <div className={`${tCard} flex flex-col items-center px-6 py-14 text-center`}><TreeArt size={64} />
          <h2 className="mt-3 text-[17px] font-bold text-[#0b1f3a]">{plain ? t("empty") : t("noMatch")}</h2>{plain && <p className="mt-1 max-w-md text-[14.5px] text-[#4b5b70]">{t("emptySub")}</p>}</div>
      ) : (<>
        <section className={`${tCard} hidden overflow-hidden md:block`}>
          <table className="w-full border-separate border-spacing-0 text-[14px] text-[#0b1f3a]">
            <thead><tr><th scope="col" className={th}>{t("customer")}</th><th scope="col" className={th}>{t("colTrees")}</th><th scope="col" className={th}>{t("colVisit")}</th><th scope="col" className={th}>{t("colState")}</th><th scope="col" className={`${th} !text-right`}>{t("total")}</th><th scope="col" className={th}><span className="sr-only">{tc("delete")}</span></th></tr></thead>
            <tbody>{page.rows.map((r) => (
              <tr key={r.id} onClick={() => router.push(`/dashboard/jobs/trees/${r.id}`)} className="cursor-pointer transition-colors hover:bg-[#f4f7fa]">
                <td className={td}><Link prefetch={false} href={`/dashboard/jobs/trees/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold">{r.customer || t("noCustomer")}</Link>{place(r) && <p className={tSub}>{place(r)}</p>}</td>
                <td className={td}>{trees(r)}</td><td className={`${td} whitespace-nowrap`}>{when(r.visit_at)}</td><td className={td}>{badge(r.state)}</td><td className={`${td} text-right font-bold tabular-nums`}>{money(r)}</td><td className={`${td} w-12 !py-1.5`}>{trash(r)}</td>
              </tr>))}</tbody>
          </table>
        </section>
        <div className="grid gap-2.5 md:hidden">{page.rows.map((r) => (
          <div key={r.id} className={`${tCard} relative p-4`}>
            <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><Link prefetch={false} href={`/dashboard/jobs/trees/${r.id}`} className="text-[15.5px] font-semibold text-[#0b1f3a] after:absolute after:inset-0">{r.customer || t("noCustomer")}</Link><p className={`truncate ${tSub}`}>{place(r) || "—"}</p></div>{badge(r.state)}</div>
            <div className="mt-2 flex items-center gap-2 text-[13.5px] text-[#4b5b70]"><span className="min-w-0 flex-1">{when(r.visit_at)}{r.n ? ` · ${r.only_stump ? t("nStumps", { n: r.n }) : t("nTrees", { n: r.n })}` : ""}{r.wires ? <span className="block font-semibold text-[#b4123c]">{t("nWires", { n: r.wires })}</span> : null}</span><b className="text-[15.5px] font-bold tabular-nums text-[#0b1f3a]">{money(r)}</b>{trash(r)}</div>
          </div>))}</div>
        {page.more && <button type="button" disabled={busy} onClick={more} className="mx-auto mt-4 flex h-11 items-center rounded-xl border border-[#cbd5df] bg-white px-5 text-[14px] font-semibold text-[#0b1f3a] hover:border-[#0b1f3a] disabled:opacity-60">{busy ? tc("loading") : t("more")}</button>}
      </>)}
      <Toast text={toast} />
    </div>
  );
}

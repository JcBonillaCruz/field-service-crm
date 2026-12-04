"use client";

import { confirmDelete } from "@/lib/confirm";
import { bustCache } from "@/lib/cache-client";
import { useSwipe } from "@/components/ui/useSwipe";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CouponRow, HistoryRow, REDEMPTION_OPTIONS } from "@/lib/catalog";
import { useTranslations } from "next-intl";
import { ViewTx, useViewTx } from "@/i18n/useViewTx";
import { CloseButton, ICONS, MoreMenu, PencilButton, Tabs, Timeline } from "@/components/catalog/DetailBits";
import { Tip } from "@/components/catalog/FormBits";

const TABS = ["details", "transactions", "logs"];
const RIBBON = {
  active: { bg: "bg-[#16a34a]", fold: "border-t-[#0f6b31]" },
  inactive: { bg: "bg-slate-500", fold: "border-t-slate-700" },
  expired: { bg: "bg-[#e11d48]", fold: "border-t-[#9f1239]" },
  used: { bg: "bg-[#d97706]", fold: "border-t-[#92400e]" },
};

export default function CouponDetailView({ coupon, history }: { coupon: CouponRow; history: HistoryRow[] }) {
  const t = useTranslations("couponDetail");
  const tc = useTranslations("common");
  const vx = useViewTx("coupons");
  const router = useRouter();
  const [tab, setTab] = useState(TABS[0]);
  const ti = TABS.indexOf(tab);
  const swipe = useSwipe(() => ti > 0 && setTab(TABS[ti - 1]), () => ti < TABS.length - 1 && setTab(TABS[ti + 1]));
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const s = vx.coupon(coupon);
  const rib = RIBBON[s.tone];
  const logs = activity(history, coupon, t, vx);
  const redemption = vx.choice(coupon.redemption_type, REDEMPTION_OPTIONS.find((r) => r.value === coupon.redemption_type)?.label.replace("-", " ") ?? "");
  const disc = vx.discount(coupon);
  const maxR = coupon.max_redemptions ?? t("unlimited");
  const used = coupon.max_redemptions ? t("usedOf", { n: coupon.redemptions, max: coupon.max_redemptions }) : String(coupon.redemptions);
  const discKind = coupon.discount_type === "percent" ? t("percentage") : t("flat");

  async function toggleActive() {
    setBusy(true);
    const { error } = await createClient().from("coupons").update({ is_active: !coupon.is_active }).eq("id", coupon.id);
    setBusy(false);
    if (error) return setMsg(t("eStatus"));
    await bustCache("catalog"); router.refresh();
  }
  async function remove() {
    if (!(await confirmDelete({ title: t("delQ", { code: coupon.code }), download: { filename: coupon.code, data: coupon } }))) return;
    const { error } = await createClient().from("coupons").delete().eq("id", coupon.id);
    if (error) return setMsg(t("eDel"));
    await bustCache("catalog"); router.replace("/dashboard/coupons");
    router.refresh();
  }
  async function copy() {
    try { await navigator.clipboard.writeText(coupon.code); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* sin permiso */ }
  }

  return (
    <div className="flex min-h-full flex-col bg-[#f7f9fa]">
      <div className="flex items-center justify-between gap-3 bg-white px-5 pt-4 pb-3 sm:px-7">
        <h1 className="truncate text-[19px] lg:text-[21px] font-semibold tracking-tight text-[#0b1f3a]">{coupon.name}</h1>
        <CloseButton href="/dashboard/coupons" red />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-y border-slate-200 bg-white px-5 py-2 sm:px-7">
        <PencilButton href={`/dashboard/coupons/${coupon.id}/edit`} label={tc("edit")} withText />
        <button type="button" disabled={busy} onClick={toggleActive}
          className="group/act flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#14a39a] hover:bg-[#e9f7f4] hover:text-[#0f766e] hover:shadow-md disabled:opacity-60">
          <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-300 group-hover/act:rotate-90" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d={coupon.is_active ? ICONS.off : ICONS.on} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {coupon.is_active ? t("markInactive") : t("markActive")}
        </button>
        <MoreMenu dots label={t("moreActions")} actions={[
          { label: t("clone"), href: `/dashboard/coupons/new?clone=${coupon.id}`, icon: ICONS.clone },
          { label: tc("delete"), onClick: remove, danger: true, icon: ICONS.trash },
        ]} />
      </div>
      {msg && <p role="alert" className="mx-5 mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:mx-7">{msg}</p>}

      <div className="space-y-4 p-4 sm:p-6">
        {/* Tarjeta del cupón con su cintita de estado */}
        <div className="relative rounded-xl border border-slate-200 bg-white px-4 pb-5 pt-12 shadow-[0_1px_2px_rgba(15,40,60,0.04)] sm:px-6">
          <span key={s.tone} className={`absolute -left-1.5 top-3.5 rounded-r-md rounded-tl-sm px-3 py-1 text-xs font-semibold text-white shadow-sm animate-[bp-fade_0.35s_ease-out] ${rib.bg}`}>
            {s.label}
            <span className={`absolute left-0 top-full h-0 w-0 border-l-[6px] border-t-[6px] border-l-transparent ${rib.fold}`} />
          </span>
          <div className="flex flex-col gap-5 sm:px-1 md:flex-row md:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <div className="flex h-16 min-w-[5.5rem] shrink-0 flex-col items-center justify-center rounded-lg border border-slate-200 bg-[#fafbfc] px-3">
                <span className="text-xl font-semibold leading-none text-[#0b1f3a]">{disc}</span>
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{t("discount")}</span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold text-[#0b1f3a]">{coupon.name}</p>
                <p className="text-sm text-slate-500">{t("redemption")}: <span className="font-medium text-[#0b1f3a]">{redemption}{coupon.cycles ? ` (${t("cycles", { n: coupon.cycles })})` : ""}</span></p>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-between gap-4 border-t border-slate-100 pt-4 md:border-t-0 md:pt-0">
              <div className="border-l-2 border-[#e8713a] pl-4">
                <p className="text-sm text-slate-500">{t("expires")}</p>
                <p className="text-lg font-semibold text-[#0b1f3a]">{coupon.expires_on ? vx.date(coupon.expires_on) : t("never")}</p>
              </div>
              <button type="button" onClick={copy} title={t("copy")}
                className="group/code shrink-0 rounded-lg border border-dashed border-[#16a34a]/60 bg-[#f3fbf6] px-4 py-2 text-left transition-all hover:-translate-y-0.5 hover:border-[#16a34a] hover:shadow-md">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#16a34a]">{t("code")} :</span>
                <span className="flex items-center gap-2 font-mono text-[15px] font-semibold text-[#0b1f3a]">
                  {coupon.code}
                  {copied ? (
                    <svg viewBox="0 0 20 20" className="h-4 w-4 text-[#16a34a]" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>
                  ) : (
                    <svg viewBox="0 0 20 20" className="h-4 w-4 text-[#16a34a] transition-transform group-hover/code:scale-110" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={ICONS.clone} strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                </span>
                <span className={`block text-[11px] text-[#16a34a] transition-opacity ${copied ? "opacity-100" : "opacity-0"}`}>{t("copied")}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ===== Computadora: pestañas ===== */}
        <div className="hidden rounded-xl border border-slate-200 bg-white lg:block">
          <Tabs tabs={TABS} active={tab} onChange={setTab} label={(x) => t(`tab.${x}` as never)} />
          <div {...swipe} key={tab} className="animate-[bp-fade_0.2s_ease-out]">
          {tab === "details" && (
            <dl className="grid grid-cols-2 gap-x-10 gap-y-1 px-7 py-5 text-[15px]">
              <Row label={t("name")}>{coupon.name}</Row>
              <Row label={t("codeL")}>{coupon.code}</Row>
              <Row label={t("redemption")}>{redemption}</Row>
              <Row label={t("maxR")} tip={t("maxTip")}>{maxR}</Row>
              <Row label={t("product")}>
                <Link prefetch={false} href={`/dashboard/coupons?q=${encodeURIComponent(coupon.catalog_products?.name ?? "")}`} className="text-[#2563eb] hover:underline">{coupon.catalog_products?.name ?? "—"}</Link>
              </Row>
              <Row label={t("timesUsed")}>{used}</Row>
              <Row label={t("discount")}>{disc} ({discKind})</Row>
              <Row label={t("createdOn")}>{vx.date(coupon.created_at)}</Row>
            </dl>
          )}
          {tab === "transactions" && <CouponUses couponId={coupon.id} />}
          {tab === "logs" && (
            <ul className="px-7 py-2">
              {logs.map((l) => (
                <li key={l.id} className="grid grid-cols-[15rem_minmax(0,1fr)] items-center gap-6 border-b border-slate-100 py-4 last:border-b-0">
                  <span className="text-[14px] text-slate-500">{vx.dateTime(l.when)}</span>
                  <span className="flex items-center gap-3 text-[14px] text-[#0b1f3a]">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#fde8dc] text-[#e8713a]">
                      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3.5 8.5V5A1.5 1.5 0 0 1 5 3.5h3.5l8 8-5 5-8-8z" strokeLinejoin="round" /><circle cx="7" cy="7" r="1" fill="currentColor" /></svg>
                    </span>
                    <span>{l.title}{l.who && <span className="text-slate-500"> {t("by", { who: l.who })}</span>}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          </div>
        </div>

        {/* ===== Celular: todo en una sola pantalla, sin pestañas ===== */}
        <div className="space-y-4 lg:hidden">
          <section className="rounded-xl border border-slate-200 bg-white px-4 py-4">
            <h2 className="mb-2 text-[15px] font-semibold text-[#0b1f3a]">{t("tab.details")}</h2>
            <dl className="divide-y divide-slate-100 text-[15px]">
              <MRow label={t("name")}>{coupon.name}</MRow>
              <MRow label={t("codeL")}>{coupon.code}</MRow>
              <MRow label={t("redemption")}>{redemption}</MRow>
              <MRow label={t("maxR")} tip={t("maxTip")}>{maxR}</MRow>
              <MRow label={t("product")}>
                <Link prefetch={false} href={`/dashboard/coupons?q=${encodeURIComponent(coupon.catalog_products?.name ?? "")}`} className="text-[#2563eb] hover:underline">{coupon.catalog_products?.name ?? "—"}</Link>
              </MRow>
              <MRow label={t("timesUsed")}>{used}</MRow>
              <MRow label={t("discount")}>{disc} ({discKind})</MRow>
              <MRow label={t("createdOn")}>{vx.date(coupon.created_at)}</MRow>
            </dl>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white px-4 py-4">
            <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{t("tab.transactions")}</h2>
            <div className="-mx-4"><CouponUses couponId={coupon.id} compact /></div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white px-4 py-4">
            <h2 className="mb-4 text-[15px] font-semibold text-[#0b1f3a]">{t("activity")}</h2>
            <Timeline rows={logs} />
          </section>
        </div>
      </div>
    </div>
  );
}

// Mensajes del historial como Zoho: "Status of Coupon with code X has been changed from Active to Inactive."
function activity(history: HistoryRow[], c: CouponRow, t: ReturnType<typeof useTranslations<"couponDetail">>, vx: ViewTx) {
  const list = history.length ? history : [{ id: "c", action: "created", actor_name: null, changes: null, created_at: c.created_at }];
  return list.map((h) => {
    const fields = (h.changes ?? []).map((k) => vx.histField(k));
    const title =
      h.action === "marked as inactive" ? t("logOff", { code: c.code })
        : h.action === "marked as active" ? t("logOn", { code: c.code })
          : h.action === "created" ? t("logAdded", { code: c.code })
            : h.action === "imported" ? t("logImported", { code: c.code })
              : fields.length ? t("logUpdatedF", { code: c.code, fields: fields.join(", ") }) : t("logUpdated", { code: c.code });
    return { id: h.id, title, who: h.actor_name, when: h.created_at };
  });
}

function NoTransactions() {
  const t = useTranslations("couponDetail");
  return (
    <div className="px-7 py-14 text-center text-slate-500">
      {t("notUsed")}
      <span className="mt-1 block text-xs text-slate-400">{t("notUsedText")}</span>
    </div>
  );
}

function MRow({ label, children }: { label: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right text-[#0b1f3a]">{children}</dd>
    </div>
  );
}

function Row({ label, tip, children }: { label: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[11rem_minmax(0,1fr)] gap-4 py-1.5">
      <dt className="text-slate-500">
        {tip ? <Tip text={tip}><span className="cursor-help border-b border-dotted border-slate-400">{label}</span></Tip> : label}
      </dt>
      <dd className="min-w-0 text-[#0b1f3a]">{children}</dd>
    </div>
  );
}

// Paso 7.3c · Dónde se usó el código (trabajos, limpiezas recurrentes, cotizaciones y facturas)
type UseRow = { id: string; kind: "job" | "plan" | "quote" | "invoice"; ref_id: string; ref_number: string | null; customer_name: string | null; amount: number; created_at: string; created_by_name: string | null };
const USE_HREF: Record<UseRow["kind"], string> = { job: "/dashboard/jobs/", plan: "/dashboard/jobs/plans/", quote: "/dashboard/quotes/", invoice: "/dashboard/invoices/" };
function CouponUses({ couponId, compact = false }: { couponId: string; compact?: boolean }) {
  const t = useTranslations("couponDetail");
  const [rows, setRows] = useState<UseRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    createClient().from("coupon_uses").select("id, kind, ref_id, ref_number, customer_name, amount, created_at, created_by_name").eq("coupon_id", couponId).order("created_at", { ascending: false })
      .then(({ data }) => { if (alive) setRows((data ?? []) as UseRow[]); }, () => alive && setRows([]));
    return () => { alive = false; };
  }, [couponId]);
  if (!rows) return <p className="px-7 py-10 text-center text-[13.5px] text-slate-400">…</p>;
  if (!rows.length) return compact ? <p className="px-4 pt-2 text-sm text-slate-500">{t("notUsed")}</p> : <NoTransactions />;
  return (
    <ul className={compact ? "divide-y divide-slate-100" : "divide-y divide-slate-100 px-4 py-2"}>
      {rows.map((r) => (
        <li key={r.id}>
          <Link prefetch={false} href={`${USE_HREF[r.kind]}${r.ref_id}`} className="flex items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-[#f6fbfa]">
            <span className="shrink-0 rounded-full bg-[#eef4ff] px-2 py-0.5 text-[11.5px] font-semibold text-[#2563eb]">{t(`useKind.${r.kind}`)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{r.ref_number ?? "—"}{r.customer_name ? ` · ${r.customer_name}` : ""}</span>
              <span className="block truncate text-[12px] text-slate-400">{new Date(r.created_at).toLocaleString()}{r.created_by_name ? ` · ${r.created_by_name}` : ""}</span>
            </span>
            {Number(r.amount) > 0 && <span className="shrink-0 text-[13.5px] font-semibold tabular-nums text-[#e11d48]">−${Number(r.amount).toFixed(2)}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}


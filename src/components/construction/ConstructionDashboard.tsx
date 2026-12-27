"use client";

import PermitsSummary from "@/components/permits/PermitsSummary";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { money } from "@/lib/finance-period";
import { Project, projectCode, shortDay, tinyDay, todayStr, diffDays } from "@/lib/construction-projects";
import {
  DashAlert, DashCheck, DashCo, DashInvoice, DashShop, DashPayment, DashPunch, DashSub, HEALTH_STYLE, HealthKey, bal, buildDashboard,
} from "@/lib/construction-dashboard";
import { invoiceArgs } from "@/lib/progress-invoice";
import { SUB_TONE, r2 as round2 } from "@/lib/construction-costs";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { Toast } from "@/components/sales/SalesBits";
import { OutlineTag, ConstructionArt } from "@/components/AppIcons";
import { Icon, btn, btnPri, card, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.6 · Tablero de Construcción (pantalla 1 del diseño aprobado 7 dic 2026)
//   Circulito de alertas (campana con onda y número) → pantalla en gris + alertas al centro.
//   Tocar una alerta: se quita, lleva al lugar y el contador baja. "Marcar todas como vistas".
//   5 tarjetas · salud (dona) · cobrado vs. por cobrar · anillos de avance · listas para cobrar
//   · necesita atención · proyectos en curso · esta semana. Todo es clic.
// C.7: Subcontratistas · cómo van (solo dueño/manager). Quejas/punch list (C.8) se agregan cuando existan.
// =====================================================================

const P = "/dashboard/construction/projects";
const sel = "!border-[#14a39a] ring-2 ring-[#14a39a]/20";
const hov = "transition hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)]";

const ALERT_STYLE: Record<DashAlert["type"], { c: string; bg: string; d: string }> = {
  overdue: { c: "#be123c", bg: "#fff1f2", d: "M14 2H6v20h12V6zM14 2v4h4M12 11v4M12 18h.01" },
  verylate: { c: "#be123c", bg: "#fff1f2", d: "M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20" },
  late: { c: "#c2410c", bg: "#fff7ed", d: "M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20" },
  stop: { c: "#475569", bg: "#f1f5f9", d: "M10 15V9M14 15V9M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20" },
  ready: { c: "#0f766e", bg: "#e9f7f4", d: "m5 12 5 5 9-10" },
  cowait: { c: "#c2410c", bg: "#fff7ed", d: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4" },
  codecl: { c: "#be123c", bg: "#fff1f2", d: "M18 6 6 18M6 6l12 12" },
  sublate: { c: "#c2410c", bg: "#fff7ed", d: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z" },
  complaint: { c: "#be123c", bg: "#fff1f2", d: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM12 8v4M12 15.5h.01" },
  shoplate: { c: "#c2410c", bg: "#fff7ed", d: "M4 7h16v13H4zM4 12h16M10 7v13M8 3h8v4H8z" },
  stagecheck: { c: "#c2410c", bg: "#fff7ed", d: "M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11" },
};
const DOT: Record<DashAlert["type"], string> = { complaint: "#e11d48", overdue: "#e11d48", verylate: "#e11d48", late: "#ea580c", stop: "#64748b", ready: "#059669", cowait: "#ea580c", codecl: "#e11d48", sublate: "#ea580c", shoplate: "#ea580c", stagecheck: "#ea580c" };

function KIcon({ bg, fg, children }: { bg: string; fg: string; children: React.ReactNode }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]" style={{ background: bg, color: fg }}>
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </span>
  );
}

function Ring({ pct, color, size = 56 }: { pct: number; color: string; size?: number }) {
  const C = 2 * Math.PI * 22;
  return (
    <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
      <circle cx="28" cy="28" r="22" fill="none" stroke="#eef2f4" strokeWidth="6" />
      <circle cx="28" cy="28" r="22" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(Math.min(100, pct) / 100) * C} ${C}`} transform="rotate(-90 28 28)" />
      <text x="28" y="32" textAnchor="middle" fontSize="12" fontWeight="800" fill="#0b1f3a">{pct}%</text>
    </svg>
  );
}

export default function ConstructionDashboard({ companyId, companyName, actor, canCost, needsSql, hasTemplates, projects, invoices, payments, changeOrders, seen, costs, subs = [], punch = [], diaryLogs = [], hasSite = false, shop = null, checks = [] }: {
  companyId: string; companyName: string; actor: string; canCost: boolean; needsSql: boolean; hasTemplates: boolean;
  projects: Project[]; invoices: DashInvoice[]; payments: DashPayment[]; changeOrders: DashCo[]; seen: string[]; costs: [string, number][] | null; subs?: DashSub[];
  punch?: DashPunch[]; diaryLogs?: string[]; hasSite?: boolean; // Paso C.8
  shop?: DashShop[] | null; // Paso C.9: órdenes del taller (solo fábricas de gabinetes)
  checks?: DashCheck[]; // Paso C.10: visitas terminadas por confirmar
}) {
  const t = useTranslations("cdash");
  const tcc = useTranslations("ccost");
  const locale = useLocale();
  const router = useRouter();
  const [today, setToday] = useState(todayStr());
  useEffect(() => { setToday(todayStr()); }, []);
  const ts = useTranslations("csite");
  const d = useMemo(() => buildDashboard(projects, invoices, payments, changeOrders, costs ? new Map(costs) : null, today, subs, punch,
    diaryLogs.filter((k) => k.endsWith(`|${today}`)).map((k) => k.split("|")[0]), shop ?? [], checks),
    [projects, invoices, payments, changeOrders, costs, today, subs, punch, diaryLogs, shop, checks]);

  const [seenSet, setSeenSet] = useState<Set<string>>(() => new Set(seen));
  const fresh = d.alerts.filter((a) => !seenSet.has(a.key));
  const [open, setOpen] = useState(false);
  // Al tocar una tarjeta (o un grupo de la dona) el detalle se abre AQUÍ, abajo de las tarjetas; "Ver todos" lleva a la sección
  type PanelKey = "active" | "ready" | "owed" | "collected" | "margin" | HealthKey;
  const [panel, setPanel] = useState<PanelKey | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggle = (k: PanelKey) => setPanel((v) => (v === k ? null : k));
  useEffect(() => { if (panel) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [panel]);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);

  async function markSeen(keys: string[]) {
    if (!keys.length) return;
    setSeenSet((s) => { const n = new Set(s); keys.forEach((k) => n.add(k)); return n; });
    await createClient().from("construction_alert_seen").upsert(keys.map((key) => ({ company_id: companyId, key })), { onConflict: "company_id,user_id,key", ignoreDuplicates: true });
  }
  async function openAlert(a: DashAlert) {
    await markSeen([a.key]);
    setOpen(false);
    router.push(a.href);
  }

  // Crear (o abrir) la factura de avance de una etapa lista para cobrar
  async function createInvoice(x: (typeof d.ready)[number]) {
    if (x.draft) { router.push(`/dashboard/invoices/${x.draft.id}`); return; }
    setBusy(x.pay.id);
    const { data, error } = await createClient().rpc("construction_progress_invoice", { ...invoiceArgs(x.r.p, x.pay), p_actor: actor });
    setBusy(null);
    if (error || !data) { setToast(t("invErr")); return; }
    router.push(`/dashboard/invoices/${data as string}`);
  }

  // ---------- textos ----------
  const fmtDay = (s: string) => {
    const [y, m, dd] = s.split("-").map(Number);
    const dt = new Date(y, m - 1, dd);
    return `${dt.toLocaleDateString(locale === "es" ? "es-US" : "en-US", { weekday: "short" }).replace(".", "")} ${m}/${dd}`;
  };
  const longToday = (() => {
    const [y, m, dd] = today.split("-").map(Number);
    return `${new Date(y, m - 1, dd).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { weekday: "long" })}, ${m}/${dd}/${y}`;
  })();
  const ago = (s: string | null) => {
    if (!s) return "";
    const day = s.slice(0, 10);
    const n = diffDays(day, today);
    if (n <= 0) return t("ago.today");
    if (n === 1) return t("ago.yesterday");
    return t("ago.days", { n });
  };
  const aText = (a: DashAlert) => {
    const p = { ...a.p, amount: typeof a.p.amount === "number" ? money(a.p.amount) : "" };
    return { title: t(`al.${a.type}.t`, p), desc: t(`al.${a.type}.d`, p), fix: t(`al.${a.type}.fix`, p) };
  };
  const monthName = (m: number) => new Date(2026, m, 1).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { month: "short" }).replace(".", "");


  // ---------- detalle de una tarjeta (en la misma página) ----------
  const isHealth = (k: PanelKey | null): k is HealthKey => !!k && ["ontime", "risk", "verylate", "stopped"].includes(k);
  const row = "grid items-center gap-3 border-t border-[#eef2f4] py-2.5 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f7fbfa]";
  const projRow = (r: (typeof d.rows)[number]) => (
    <Link prefetch={false} key={r.p.id} href={`${P}/${r.p.id}?from=dash`} className={`${row} grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_120px_110px]`}>
      <div className="min-w-0"><div className="truncate font-bold">{r.p.name}</div><div className="truncate text-[11.5px] text-[#5b6b80]">{[r.p.customer_name, projectCode(r.p.number)].filter(Boolean).join(" · ")}</div></div>
      <div className="hidden min-w-0 sm:block"><OutlineTag tone={HEALTH_STYLE[r.health].tone}>{r.health === "stopped" ? t("h.stopped") : r.prog.late > 0 ? t("sched.late", { n: r.prog.late }) : t("h.ontime")}</OutlineTag><div className="mt-0.5 truncate text-[11.5px] text-[#5b6b80]">{r.cur?.name ?? t("noStage")}</div></div>
      <div className="hidden sm:block"><div className="text-[11.5px] font-bold" style={{ color: HEALTH_STYLE[r.health].c }}>{r.prog.actual}%</div><div className="mt-1 h-1.5 rounded-full bg-[#edf1f3]"><div className="h-1.5 rounded-full" style={{ width: `${r.prog.actual}%`, background: HEALTH_STYLE[r.health].c }} /></div></div>
      <div className="text-right"><div className="text-[11px] text-[#5b6b80]">{t("col.balance")}</div><b>{money(r.m.balance)}</b></div>
    </Link>
  );
  function renderPanel(k: PanelKey) {
    const cfg: Record<PanelKey, { title: string; all: string; allLabel: string }> = {
      active: { title: t("k.active"), all: `${P}?filter=open&from=dash`, allLabel: t("pn.allProjects") },
      ready: { title: t("k.ready"), all: `${P}?filter=ready&from=dash`, allLabel: t("pn.allProjects") },
      owed: { title: t("k.owed"), all: "/dashboard/invoices", allLabel: t("pn.allInvoices") },
      collected: { title: t("k.collected"), all: "/dashboard/invoices", allLabel: t("pn.allInvoices") },
      margin: { title: t("k.margin"), all: `${P}?filter=open&from=dash`, allLabel: t("pn.allProjects") },
      ontime: { title: t("h.ontime"), all: `${P}?filter=ontime&from=dash`, allLabel: t("pn.allProjects") },
      risk: { title: t("h.risk"), all: `${P}?filter=risk&from=dash`, allLabel: t("pn.allProjects") },
      verylate: { title: t("h.verylate"), all: `${P}?filter=verylate&from=dash`, allLabel: t("pn.allProjects") },
      stopped: { title: t("h.stopped"), all: `${P}?filter=stopped&from=dash`, allLabel: t("pn.allProjects") },
    };
    const c = cfg[k];
    let body: React.ReactNode = null; let count = 0;
    if (k === "active" || isHealth(k)) {
      const list = k === "active" ? d.rows : d.rows.filter((r) => r.health === k);
      count = list.length; body = list.slice(0, 8).map(projRow);
    } else if (k === "ready") {
      count = d.ready.length;
      body = d.ready.slice(0, 8).map((x) => (
        <div key={x.pay.id} className={`${row} grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_110px_auto]`}>
          <Link prefetch={false} href={`${P}/${x.r.p.id}?from=dash`} className="min-w-0 hover:text-[#0f766e]"><div className="truncate font-bold">{x.r.p.name}</div><div className="truncate text-[11.5px] text-[#5b6b80]">{x.r.p.customer_name}</div></Link>
          <div className="hidden min-w-0 truncate text-[12.5px] text-[#3b4c63] sm:block">{x.stageName ? t("payStage", { n: x.pay.n, stage: x.stageName }) : t("paySign", { n: x.pay.n })}</div>
          <b className="hidden text-right sm:block">{money(x.pay.amount)}</b>
          <button type="button" disabled={busy === x.pay.id} onClick={() => createInvoice(x)} className={`${btnPri} px-2.5 text-[12.5px]`}>{busy === x.pay.id ? t("creating") : x.draft ? t("openInvoice") : t("createInvoice")}</button>
        </div>
      ));
    } else if (k === "owed") {
      const list = [...d.owed].sort((a, b) => String(a.due_date ?? "9").localeCompare(String(b.due_date ?? "9")));
      count = list.length;
      body = list.slice(0, 8).map((x) => {
        const late = x.due_date && x.due_date < today;
        const pr = x.construction_project_id ? d.byId.get(x.construction_project_id) : undefined;
        return (
          <Link prefetch={false} key={x.id} href={`/dashboard/invoices/${x.id}`} className={`${row} grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_110px]`}>
            <div className="min-w-0"><div className="truncate font-bold">{x.number}</div><div className="truncate text-[11.5px] text-[#5b6b80]">{pr?.name ?? ""}</div></div>
            <div className="hidden sm:block">{late ? <OutlineTag tone="red">{t("pn.overdueDays", { n: diffDays(x.due_date as string, today) })}</OutlineTag> : <span className="text-[12px] text-[#5b6b80]">{x.due_date ? t("pn.dueOn", { d: shortDay(x.due_date) }) : ""}</span>}</div>
            <b className="text-right">{money(bal(x))}</b>
          </Link>
        );
      });
    } else if (k === "collected") {
      count = d.monthPays.length;
      body = d.monthPays.slice(0, 8).map((x, i) => (
        <Link prefetch={false} key={i} href={`/dashboard/invoices/${x.invoice_id}`} className={`${row} grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[90px_minmax(0,1.3fr)_110px]`}>
          <span className="hidden text-[12px] text-[#5b6b80] sm:block">{shortDay(x.paid_on.slice(0, 10))}</span>
          <div className="min-w-0"><div className="truncate font-bold">{x.number}</div><div className="truncate text-[11.5px] text-[#5b6b80]">{x.project?.name ?? ""}</div></div>
          <b className="text-right text-[#047857]">{money(Number(x.amount))}</b>
        </Link>
      ));
    } else if (k === "margin") {
      const list = [...d.marginRows].sort((a, b) => (b.pct ?? -999) - (a.pct ?? -999));
      count = list.length;
      body = list.slice(0, 8).map((x) => (
        <Link prefetch={false} key={x.r.p.id} href={`${P}/${x.r.p.id}?from=dash`} className={`${row} grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_110px_110px_110px]`}>
          <div className="min-w-0"><div className="truncate font-bold">{x.r.p.name}</div><div className="truncate text-[11.5px] text-[#5b6b80]">{t("col.contract")} {money(x.r.m.current)}</div></div>
          <div className="hidden text-right sm:block"><div className="text-[11px] text-[#5b6b80]">{t("pn.cost")}</div><b className="text-[#be123c]">{x.cost ? money(x.cost) : "—"}</b></div>
          <div className="hidden text-right sm:block"><div className="text-[11px] text-[#5b6b80]">{t("pn.profit")}</div><b className="text-[#047857]">{x.cost ? money(x.profit) : "—"}</b></div>
          <div className="text-right"><b style={{ color: x.pct == null ? "#94a3b8" : x.pct >= 0 ? "#047857" : "#be123c" }}>{x.pct == null ? t("pn.noCost") : `${x.pct}%`}</b></div>
        </Link>
      ));
    }
    return (
      <div ref={panelRef} className={`${card} mt-3.5 scroll-mt-4 p-4 animate-[bpPop_.16s_ease-out]`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{c.title} <span className="font-semibold text-[#94a3b8]">· {count}</span></h2>
          <div className="flex items-center gap-2">
            <Link prefetch={false} href={c.all} className={`${btn} px-3 py-1.5 text-[12.5px]`}>{c.allLabel}</Link>
            <FloatClose onClick={() => setPanel(null)} label={t("close")} />
          </div>
        </div>
        <div className="mt-2">{count === 0 ? <p className="py-3 text-[13px] text-[#5b6b80]">{t("pn.empty")}</p> : body}</div>
        {count > 8 && <Link prefetch={false} href={c.all} className="mt-2 block text-right text-[12.5px] font-bold text-[#0f766e]">{t("pn.more", { n: count - 8 })}</Link>}
      </div>
    );
  }

  if (needsSql) return <section className="px-5 py-10 text-center text-[14px] text-slate-500">{t("needsSql")}</section>;

  const H: HealthKey[] = ["ontime", "risk", "verylate", "stopped"];
  const totalOpen = d.openCount;
  const C = 2 * Math.PI * 46;
  let off = 0;
  const maxBar = Math.max(1, ...d.months.map((m) => Math.max(m.paid, m.due)));
  const attention = d.alerts.slice(0, 6);

  return (
    <section className="px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{companyName} · {longToday}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={() => setOpen(true)} aria-label={t("alertsAria")}
            className="flex items-center gap-2.5 rounded-full border border-[#d6e6e2] bg-white py-1 pl-1 pr-3.5 transition-colors hover:border-[#14a39a] hover:bg-[#e9f7f4]">
            <span className="relative flex h-[38px] w-[38px] items-center justify-center rounded-full bg-[#e9f7f4]">
              {fresh.length > 0 && <span className="absolute inset-0 rounded-full border-2 border-[#14a39a] animate-[bpRipple_1.8s_ease-out_infinite]" />}
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f766e" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
              {fresh.length > 0 && <span className="absolute -right-1 -top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-2 border-white bg-[#e11d48] px-1 text-[10px] font-extrabold text-white">{fresh.length}</span>}
            </span>
            <span className="text-left leading-tight">
              <b className="block text-[13px] text-[#0b1f3a]">{fresh.length ? t("newAlerts", { n: fresh.length }) : t("noNewAlerts")}</b>
              <span className="block text-[11px] text-[#5b6b80]">{t("tapToSee")}</span>
            </span>
          </button>
          {shop && <Link prefetch={false} href="/dashboard/construction/shop" className={btn}><Icon d="M4 7h16v13H4zM4 12h16M10 7v13M8 3h8v4H8z" />{ts("shopBtn", { n: shop.filter((x) => x.station !== "done").length })}</Link>}
          {hasSite && <Link prefetch={false} href="/dashboard/construction/diary" className={btn}><Icon d="M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h3" />{ts("todayDiary")}</Link>}
          <Link prefetch={false} href={`${P}/new`} className={btn}><Icon d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" />{t("newProject")}</Link>
          <Link prefetch={false} href="/dashboard/quotes/new?staged=1" className={btnPri}><Icon d="M12 5v14M5 12h14" />{t("stagedQuote")}</Link>
        </div>
      </div>

      {/* Paso M.0b: permisos de la ciudad de todas las obras */}
      <PermitsSummary companyId={companyId} className="mt-4" />

      {totalOpen === 0 && (
        <div className={`${card} mt-5 flex flex-col items-center px-6 py-12 text-center`}>
          <ConstructionArt size={72} />
          <h2 className="mt-3 text-[16px] font-bold text-[#0b1f3a]">{t("emptyTitle")}</h2>
          <p className="mt-1 max-w-md text-[13.5px] text-[#5b6b80]">{hasTemplates ? t("emptyText") : t("emptyTpl")}</p>
          <Link prefetch={false} href={hasTemplates ? `${P}/new` : "/dashboard/construction/templates"} className={`${btnPri} mt-5`}>{hasTemplates ? t("newProject") : t("goTemplates")}</Link>
        </div>
      )}

      {/* Tarjetas principales */}
      <div className={`mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 ${canCost ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
        <button type="button" onClick={() => toggle("active")} aria-expanded={panel === "active"} className={`${card} ${hov} ${panel === "active" ? sel : ""} flex flex-col gap-3 p-4 text-left`}>
          <div className="flex items-center justify-between gap-2"><KIcon bg="#dbe7fb" fg="#1d4ed8"><path d="M3 21h18" /><path d="M5 21V7l7-4 7 4v14" fill="currentColor" fillOpacity=".16" /><path d="M9 21v-5h6v5" /><path d="M9 10h.01M15 10h.01" /></KIcon><OutlineTag tone="gray">{t("k.today")}</OutlineTag></div>
          <div><div className={lbl}>{t("k.active")}</div><div className="mt-0.5 text-[22px] font-extrabold tracking-tight text-[#0b1f3a]">{totalOpen}</div><div className="text-[11.5px] text-[#5b6b80]">{t("k.activeSub", { n: d.startingSoon })}</div></div>
        </button>
        <button type="button" onClick={() => toggle("ready")} aria-expanded={panel === "ready"} className={`${card} ${hov} ${panel === "ready" ? sel : ""} flex flex-col gap-3 p-4 text-left`}>
          <div className="flex items-center justify-between gap-2"><KIcon bg="#d5f0ea" fg="#0f766e"><rect x="5" y="4" width="14" height="18" rx="2" fill="currentColor" fillOpacity=".16" /><path d="M9 2h6v4H9z" /><path d="m9 14 2 2 4-4" /></KIcon><OutlineTag tone="teal">{t("k.readyTag", { n: d.ready.length })}</OutlineTag></div>
          <div><div className={lbl}>{t("k.ready")}</div><div className="mt-0.5 text-[22px] font-extrabold tracking-tight text-[#0b1f3a]">{money(d.readyAmount)}</div><div className="text-[11.5px] text-[#5b6b80]">{t("k.readySub", { n: d.ready.length })}</div></div>
        </button>
        <button type="button" onClick={() => toggle("owed")} aria-expanded={panel === "owed"} className={`${card} ${hov} ${panel === "owed" ? sel : ""} flex flex-col gap-3 p-4 text-left`}>
          <div className="flex items-center justify-between gap-2"><KIcon bg="#feecd6" fg="#c2410c"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h6" fill="currentColor" fillOpacity=".16" /><path d="M14 2v6h6" /><path d="M20 8v4" /><circle cx="18" cy="18" r="4" /><path d="M18 16.5V18l1 1" /></KIcon><OutlineTag tone={d.overdue.length ? "red" : "gray"}>{d.overdue.length ? t("k.overdueTag", { n: d.overdue.length }) : t("k.pending")}</OutlineTag></div>
          <div><div className={lbl}>{t("k.owed")}</div><div className="mt-0.5 text-[22px] font-extrabold tracking-tight text-[#0b1f3a]">{money(d.owedAmount)}</div><div className="text-[11.5px] text-[#5b6b80]">{t("k.owedSub", { n: d.owed.length, o: d.overdue.length })}</div></div>
        </button>
        <button type="button" onClick={() => toggle("collected")} aria-expanded={panel === "collected"} className={`${card} ${hov} ${panel === "collected" ? sel : ""} flex flex-col gap-3 p-4 text-left`}>
          <div className="flex items-center justify-between gap-2"><KIcon bg="#d6f5e6" fg="#047857"><rect x="2" y="6" width="20" height="13" rx="2.5" fill="currentColor" fillOpacity=".16" /><path d="M2 10h20" /><path d="M16 15h2" /><path d="M6 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" /></KIcon><OutlineTag tone="gray">{monthName(Number(today.slice(5, 7)) - 1)}</OutlineTag></div>
          <div><div className={lbl}>{t("k.collected")}</div><div className="mt-0.5 text-[22px] font-extrabold tracking-tight text-[#047857]">{money(d.collectedMonth)}</div><div className="text-[11.5px] text-[#5b6b80]">{t("k.collectedSub", { amount: money(d.contracts) })}</div></div>
        </button>
        {canCost && (
          <button type="button" onClick={() => toggle("margin")} aria-expanded={panel === "margin"} className={`${card} ${hov} ${panel === "margin" ? sel : ""} flex flex-col gap-3 p-4 text-left`}>
            <div className="flex items-center justify-between gap-2"><KIcon bg="#ebe2fd" fg="#6d28d9"><path d="M3 3v18h18" /><path d="M7 16v-3M11 16v-6M15 16v-4M19 16V7" /><path d="m7 9 4-3 4 3 4-5" /></KIcon><OutlineTag tone="gray">{t("k.onlyYou")}</OutlineTag></div>
            <div><div className={lbl}>{t("k.margin")}</div><div className="mt-0.5 text-[22px] font-extrabold tracking-tight" style={{ color: d.margin == null ? "#94a3b8" : d.margin >= 0 ? "#047857" : "#be123c" }}>{d.margin == null ? "—" : `${d.margin}%`}</div><div className="text-[11.5px] text-[#5b6b80]">{d.margin == null ? t("k.marginNone") : t("k.marginSub")}</div></div>
          </button>
        )}
      </div>

      {panel && !isHealth(panel) && renderPanel(panel)}

      {/* Gráficas */}
      {totalOpen > 0 && (
        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.2fr)]">
          <section className={`${card} p-4`}>
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("health")}</h2>
            <div className="mt-3 flex items-center gap-4">
              <svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true" className="shrink-0">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#eef2f4" strokeWidth="16" />
                {H.map((k) => {
                  const len = (d.health[k] / Math.max(1, totalOpen)) * C;
                  const el = len > 0 ? <circle key={k} cx="60" cy="60" r="46" fill="none" stroke={HEALTH_STYLE[k].c} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" /> : null;
                  off += len;
                  return el;
                })}
                <text x="60" y="58" textAnchor="middle" fontSize="24" fontWeight="800" fill="#0b1f3a">{totalOpen}</text>
                <text x="60" y="74" textAnchor="middle" fontSize="10" fill="#64748b">{t("projectsWord")}</text>
              </svg>
              <div className="flex flex-1 flex-col gap-2 text-[12.5px]">
                {H.map((k) => (
                  <button type="button" key={k} onClick={() => toggle(k)} aria-expanded={panel === k} className={`flex items-center justify-between rounded-lg px-2 py-1 text-[#0b1f3a] transition-colors hover:bg-[#e9f7f4] ${panel === k ? "bg-[#e9f7f4]" : ""}`}>
                    <span className="flex items-center gap-2"><span className="h-[9px] w-[9px] rounded-full" style={{ background: HEALTH_STYLE[k].c }} />{t(`h.${k}`)}</span><b>{d.health[k]}</b>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className={`${card} p-4`}>
            <div className="flex items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("chart")}</h2><span className={lbl}>{t("last6")}</span></div>
            <Link prefetch={false} href="/dashboard/invoices" className="mt-3 flex h-[130px] items-end gap-3">
              {d.months.map((m) => (
                <div key={m.key} className="group flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-[110px] items-end gap-[3px]">
                    <span className="w-3 rounded-md bg-[#059669] transition-opacity group-hover:opacity-80" style={{ height: `${Math.max(m.paid ? 4 : 2, (m.paid / maxBar) * 110)}px` }} />
                    <span className="w-3 rounded-md bg-[#0b1f3a]/85 transition-opacity group-hover:opacity-70" style={{ height: `${Math.max(m.due ? 4 : 2, (m.due / maxBar) * 110)}px` }} />
                  </div>
                  <span className="text-[11.5px] font-medium capitalize text-[#5b6b80]">{monthName(Number(m.key.slice(5, 7)) - 1)}</span>
                </div>
              ))}
            </Link>
            <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-[#3b4c63]">
              <span className="flex items-center gap-1.5"><span className="h-[9px] w-[9px] rounded-[3px] bg-[#059669]" />{t("paidL")} <b className="text-[#047857]">{money(d.months.reduce((a, m) => a + m.paid, 0))}</b></span>
              <span className="flex items-center gap-1.5"><span className="h-[9px] w-[9px] rounded-[3px] bg-[#0b1f3a]" />{t("dueL")} <b className="text-[#0b1f3a]">{money(d.months.reduce((a, m) => a + m.due, 0))}</b></span>
            </div>
          </section>

          <section className={`${card} p-4 lg:col-span-2 2xl:col-span-1`}>
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("rings")}</h2>
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-6 2xl:grid-cols-3">
              {d.rows.slice(0, 9).map((r) => (
                <Link prefetch={false} key={r.p.id} href={`${P}/${r.p.id}?from=dash`} className="flex flex-col items-center gap-1 rounded-xl p-1.5 text-center transition-colors hover:bg-[#e9f7f4]">
                  <Ring pct={r.prog.actual} color={HEALTH_STYLE[r.health].c} />
                  <span className="line-clamp-2 text-[11.5px] font-semibold leading-tight text-[#0b1f3a]">{r.p.name}</span>
                </Link>
              ))}
            </div>
            {d.rows.length > 9 && <Link prefetch={false} href={`${P}?filter=open&from=dash`} className="mt-2 block text-right text-[12.5px] font-bold text-[#0f766e]">{t("seeAll")}</Link>}
          </section>
        </div>
      )}

      {isHealth(panel) && renderPanel(panel)}

      {/* Listas para cobrar + atención */}
      {totalOpen > 0 && (
        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <section className={`${card} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("readyTitle")}</h2><OutlineTag tone="teal">{t("rule")}</OutlineTag></div>
            {d.ready.length === 0 && <p className="mt-4 text-[13px] text-[#5b6b80]">{t("readyNone")}</p>}
            {d.ready.map((x) => (
              <div key={x.pay.id} className="grid grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3 border-t border-[#eef2f4] py-3 text-[13px] first-of-type:mt-2 sm:grid-cols-[38px_minmax(0,1.3fr)_minmax(0,1.1fr)_110px_auto]">
                <span className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-[#e9f7f4]"><Icon d="m5 12 5 5 9-10" className="h-[18px] w-[18px] text-[#0f766e]" /></span>
                <div className="min-w-0">
                  <Link prefetch={false} href={`${P}/${x.r.p.id}?from=dash`} className="block truncate font-bold text-[#0b1f3a] hover:text-[#0f766e]">{x.r.p.name}</Link>
                  <div className="truncate text-[11.5px] text-[#5b6b80]">{[x.r.p.customer_name, projectCode(x.r.p.number)].filter(Boolean).join(" · ")}</div>
                  <div className="truncate text-[12px] text-[#3b4c63] sm:hidden">{x.stageName ? t("payStage", { n: x.pay.n, stage: x.stageName }) : t("paySign", { n: x.pay.n })} · <b className="text-[#0b1f3a]">{money(x.pay.amount)}</b></div>
                </div>
                <div className="hidden min-w-0 text-[12.5px] text-[#3b4c63] sm:block">
                  <div className="truncate">{x.stageName ? t("payStage", { n: x.pay.n, stage: x.stageName }) : t("paySign", { n: x.pay.n })}</div>
                  <div className="text-[11.5px] text-[#5b6b80]">{x.doneAt ? t("doneOn", { d: shortDay(x.doneAt) }) : t("readyNow")}</div>
                </div>
                <div className="hidden text-right sm:block"><div className="text-[15px] font-extrabold text-[#0b1f3a]">{money(x.pay.amount)}</div><div className="text-[11.5px] text-[#5b6b80]">{t("ofContract", { pct: x.pay.percent })}</div></div>
                <button type="button" disabled={busy === x.pay.id} onClick={() => createInvoice(x)} className={`${btnPri} justify-center px-2.5 text-[12.5px]`}>
                  <Icon d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" className="h-[15px] w-[15px]" />{busy === x.pay.id ? t("creating") : x.draft ? t("openInvoice") : t("createInvoice")}
                </button>
              </div>
            ))}
          </section>

          <section className={`${card} p-4`}>
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("attention")}</h2>
            {attention.length === 0 && <p className="mt-4 text-[13px] text-[#5b6b80]">{t("allGood")}</p>}
            <div className="mt-3 flex flex-col gap-1">
              {attention.map((a) => {
                const x = aText(a);
                return (
                  <Link prefetch={false} key={a.key} href={a.href} className="flex gap-2.5 rounded-xl px-2 py-2 text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8]">
                    <span className="mt-[5px] h-[9px] w-[9px] shrink-0 rounded-full animate-[bpBlink_1.2s_ease-in-out_infinite]" style={{ background: DOT[a.type] }} />
                    <span className="min-w-0 text-[13px]">
                      <b>{x.title}</b>
                      <span className="mt-px block text-[12px] text-[#5b6b80]">{x.desc}</span>
                      <span className="mt-1 block text-[12px] font-semibold text-[#0f766e]">→ {x.fix}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
            {d.alerts.length > attention.length && <button type="button" onClick={() => setOpen(true)} className="mt-2 text-[12.5px] font-bold text-[#0f766e]">{t("seeMore", { n: d.alerts.length - attention.length })}</button>}
          </section>
        </div>
      )}

      {/* Paso C.7: Subcontratistas · cómo van (solo dueño/manager) */}
      {canCost && d.subs.length > 0 && (
        <section className={`${card} mt-3.5 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("subs.title")}</h2><span className="text-[11.5px] font-semibold text-[#5b6b80]">{t("subs.private")}</span></div>
          <div className="mt-3 hidden grid-cols-[minmax(0,1.3fr)_110px_minmax(0,1.1fr)_minmax(0,1fr)_100px_100px_90px] gap-3 text-[11.5px] font-semibold uppercase text-[#5b6b80] lg:grid">
            <span>{t("subs.company")}</span><span>{t("subs.trade")}</span><span>{t("col.project")}</span><span>{t("subs.status")}</span>
            <span className="text-right">{t("subs.cost")}</span><span className="text-right">{t("subs.price")}</span><span className="text-right">{t("subs.margin")}</span>
          </div>
          {d.subs.slice(0, 8).map((x) => {
            const margin = round2(x.price - x.cost);
            return (
              <Link prefetch={false} key={x.id} href={`${P}/${x.project_id}?from=dash#subs`}
                className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-[#eef2f4] py-3 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f7fbfa] lg:grid-cols-[minmax(0,1.3fr)_110px_minmax(0,1.1fr)_minmax(0,1fr)_100px_100px_90px] lg:items-center lg:gap-3">
                <div className="col-span-2 min-w-0 lg:col-span-1"><div className="truncate font-bold">{x.name}</div>
                  <div className="truncate text-[11.5px] text-[#5b6b80]">{t("subs.refs", { q: x.quote_ref || "—", i: x.invoice_ref || "—" })} · {t("subs.paid", { a: money(x.paid) })}</div></div>
                <span className="truncate text-[#3b4c63]">{x.trade ? (tcc.has(`trades.${x.trade}`) ? tcc(`trades.${x.trade}`) : x.trade) : "—"}</span>
                <span className="truncate text-right lg:text-left">{x.project.name}</span>
                <span><OutlineTag tone={SUB_TONE[x.st.key]}>{t(`subs.st.${x.st.key}`, { n: x.st.days })}</OutlineTag></span>
                <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] lg:hidden">{t("subs.cost")}</span><b className="text-[#be123c]">{money(x.cost)}</b></span>
                <span className="lg:text-right"><span className="mr-1 text-[11px] text-[#94a3b8] lg:hidden">{t("subs.price")}</span><b>{money(x.price)}</b></span>
                <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] lg:hidden">{t("subs.margin")}</span><b style={{ color: margin >= 0 ? "#047857" : "#be123c" }}>{margin >= 0 ? money(margin) : `−${money(-margin)}`}</b></span>
              </Link>
            );
          })}
          {d.subs.length > 8 && <Link prefetch={false} href="/dashboard/construction/subcontractors" className="mt-2 inline-block text-[12.5px] font-bold text-[#0f766e]">{t("subs.seeAll", { n: d.subs.length })}</Link>}
        </section>
      )}

      {/* Paso C.8: quejas y pendientes del cliente + diario de hoy */}
      {hasSite && totalOpen > 0 && (
        <div className="mt-3.5 grid gap-3.5 xl:grid-cols-2">
          <section className={`${card} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{ts("dashComplaints")}</h2>
              {d.complaints.length > 0 ? <OutlineTag tone="red">{ts("openN", { n: d.complaints.length })}</OutlineTag> : <OutlineTag tone="green">{ts("noneOpen")}</OutlineTag>}</div>
            {d.complaints.length === 0 && d.punchRows.length === 0 && <p className="mt-3 text-[13px] text-[#5b6b80]">{ts("dashNoComplaints")}</p>}
            <div className="mt-1 flex flex-col">
              {d.complaints.slice(0, 6).map((x) => (
                <Link prefetch={false} key={x.id} href={`${P}/${x.project_id}?from=dash#punch`} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8]">
                  <span className="min-w-0"><b className="block truncate">{x.project.name} <span className="font-medium text-[#5b6b80]">· «{x.title}»</span></b>
                    <span className="block truncate text-[11.5px] text-[#5b6b80]">{[ts("reportedOn", { d: tinyDay(x.reported_on) }), x.photos ? ts("nPhotos", { n: x.photos }) : "", x.responsible ? ts("resp", { name: x.responsible }) : ""].filter(Boolean).join(" · ")}</span></span>
                  <OutlineTag tone={x.status === "fixing" ? "orange" : "red"}>{x.status === "fixing" ? ts("ps.fixing") : ts("fixIt")}</OutlineTag>
                </Link>
              ))}
              {d.punchRows.slice(0, 6).map((x) => (
                <Link prefetch={false} key={x.project.id} href={`${P}/${x.project.id}?from=dash#punch`} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8]">
                  <span className="min-w-0"><b className="block truncate">{x.project.name} <span className="font-medium text-[#5b6b80]">· {ts("punchProgress", { n: x.done, m: x.total })}</span></b>
                    <span className="mt-1 block h-1.5 max-w-[220px] rounded-full bg-[#edf1f3]"><span className="block h-1.5 rounded-full bg-[#0f766e]" style={{ width: `${Math.round((x.done / Math.max(1, x.total)) * 100)}%` }} /></span></span>
                  <OutlineTag tone="teal">{ts("inProgress")}</OutlineTag>
                </Link>
              ))}
            </div>
          </section>
          <section className={`${card} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{ts("todayTitle")}</h2>
              {d.diary.length > 0 && <OutlineTag tone={d.diary.every((x) => x.done) ? "green" : "orange"}>{ts("todayCount", { n: d.diary.filter((x) => x.done).length, m: d.diary.length })}</OutlineTag>}</div>
            {d.diary.length === 0 && <p className="mt-3 text-[13px] text-[#5b6b80]">{ts("dashNoDiary")}</p>}
            <div className="mt-1 flex flex-col">
              {d.diary.slice(0, 8).map((x) => (
                <Link prefetch={false} key={x.p.id} href={`/dashboard/construction/diary?project=${x.p.id}`} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: x.done ? "#ecfdf5" : "#fff7ed", color: x.done ? "#059669" : "#ea580c" }}><Icon d={x.done ? "m5 12 5 5 9-10" : "M12 5v14M5 12h14"} className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1"><b className="block truncate">{x.p.name}</b><span className="block truncate text-[11.5px] text-[#5b6b80]">{x.stage || projectCode(x.p.number)}</span></span>
                  <span className="shrink-0 text-[12px] font-bold" style={{ color: x.done ? "#047857" : "#c2410c" }}>{x.done ? ts("done") : ts("missing")}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Proyectos en curso */}
      {totalOpen > 0 && (
        <section className={`${card} mt-3.5 p-4`}>
          <div className="flex items-center justify-between"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("running")}</h2><Link prefetch={false} href={`${P}?filter=open&from=dash`} className="text-[13px] font-bold text-[#0f766e]">{t("seeAll")}</Link></div>
          <div className="mt-3 hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1.15fr)_minmax(0,2fr)_110px_110px] gap-3 text-[11.5px] font-semibold uppercase text-[#5b6b80] lg:grid">
            <span>{t("col.project")}</span><span>{t("col.stage")}</span><span>{t("col.progress")}</span><span className="text-right">{t("col.contract")}</span><span className="text-right">{t("col.balance")}</span>
          </div>
          {d.rows.map((r) => {
            const hs = HEALTH_STYLE[r.health];
            const sched = r.health === "stopped" ? t("sched.stopped") : r.prog.late > 0 ? t("sched.late", { n: r.prog.late }) : r.prog.planned < r.prog.actual ? t("sched.ahead") : t("sched.ontime");
            return (
              <Link prefetch={false} key={r.p.id} href={`${P}/${r.p.id}?from=dash`}
                className="grid grid-cols-1 gap-2 border-t border-[#eef2f4] py-3 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f7fbfa] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.15fr)_minmax(0,2fr)_110px_110px] lg:items-center lg:gap-3">
                <div className="min-w-0"><div className="truncate font-bold">{r.p.name}</div><div className="truncate text-[11.5px] text-[#5b6b80]">{[r.p.customer_name, projectCode(r.p.number)].filter(Boolean).join(" · ")}</div></div>
                <div className="min-w-0 text-[12.5px]">
                  <div className="flex flex-wrap items-center gap-1.5"><span className="truncate">{r.cur?.name ?? t("noStage")}</span><OutlineTag tone={hs.tone}>{t(`h.${r.health}`)}</OutlineTag></div>
                  {r.next && <div className="truncate text-[11.5px] text-[#5b6b80]">{t("next", { stage: r.next.name })}</div>}
                </div>
                <div>
                  <div className="flex justify-between text-[11.5px]"><span className="font-bold" style={{ color: hs.c }}>{r.prog.actual}% · {sched}</span><span className="text-[#5b6b80]">{t("deliver", { d: tinyDay(r.prog.end) })}</span></div>
                  <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-[#edf1f3]">
                    <div className="h-2 rounded-full" style={{ width: `${r.prog.actual}%`, background: hs.c }} />
                    {r.prog.started && <span className="absolute top-0 h-2 w-[2px] bg-[#0b1f3a]/50" style={{ left: `${Math.min(99, r.prog.planned)}%` }} title={t("plannedMark")} />}
                  </div>
                </div>
                <div className="flex justify-between lg:block lg:text-right"><span className="text-[11.5px] text-[#5b6b80] lg:hidden">{t("col.contract")}</span><b>{money(r.m.current)}</b></div>
                <div className="flex justify-between lg:block lg:text-right"><span className="text-[11.5px] text-[#5b6b80] lg:hidden">{t("col.balance")}</span><b className="text-[#0b1f3a]">{money(r.m.balance)}</b></div>
              </Link>
            );
          })}
        </section>
      )}

      {/* Esta semana */}
      {totalOpen > 0 && (
        <section className={`${card} mt-3.5 p-4`}>
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("week")}</h2>
          {d.week.length === 0 && <p className="mt-3 text-[13px] text-[#5b6b80]">{t("weekNone")}</p>}
          <div className="mt-1 grid gap-x-6 md:grid-cols-2">
            {d.week.map((e, i) => (
              <Link prefetch={false} key={i} href={e.href} className="grid grid-cols-[78px_minmax(0,1fr)] items-start gap-3 border-t border-[#eef2f4] py-2.5 text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f7fbfa]">
                <b className="capitalize text-[#0f766e]">{e.day === today ? t("todayW") : fmtDay(e.day)}</b>
                <span className="min-w-0"><span className="block truncate">{t(`ev.${e.kind}`, { title: e.title })}</span><span className="block truncate text-[11.5px] text-[#5b6b80]">{e.sub}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Pantalla en gris + alertas al centro */}
      <FloatModal open={open} onClose={() => setOpen(false)} label={t("alertsAria")} width={540}>
        <div className="flex items-center justify-between gap-3 border-b border-[#eef2f4] px-4 py-3.5">
          <span className="flex items-center gap-2.5">
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#e9f7f4]"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f766e" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg></span>
            <b className="text-[15px] text-[#0b1f3a]">{fresh.length ? t("youHave", { n: fresh.length }) : t("noNewAlerts")}</b>
          </span>
          <FloatClose onClick={() => setOpen(false)} label={t("close")} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {fresh.length === 0 && (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ecfdf5]"><Icon d="m5 12 5 5 9-10" className="h-6 w-6 text-[#059669]" /></span>
              <p className="mt-3 text-[14px] font-bold text-[#0b1f3a]">{t("allSeen")}</p>
              <p className="mt-1 text-[12.5px] text-[#5b6b80]">{t("allSeenSub")}</p>
            </div>
          )}
          {fresh.map((a) => {
            const s = ALERT_STYLE[a.type];
            const x = aText(a);
            return (
              <button type="button" key={a.key} onClick={() => openAlert(a)}
                className="grid w-full grid-cols-[38px_minmax(0,1fr)_10px] gap-3 border-b border-[#f1f4f6] px-4 py-3 text-left text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8]">
                <span className="flex h-[38px] w-[38px] items-center justify-center rounded-full" style={{ background: s.bg, color: s.c }}><Icon d={s.d} className="h-[18px] w-[18px]" /></span>
                <span className="min-w-0 text-[12.5px]">
                  <b className="block">{x.title}</b>
                  <span className="mt-px block text-[11.5px] text-[#5b6b80]">{x.desc}</span>
                  <span className="mt-1 block text-[11.5px] font-bold text-[#0f766e]">→ {x.fix}</span>
                  {a.at && <span className="mt-0.5 block text-[10.5px] text-[#94a3b8]">{ago(a.at)}</span>}
                </span>
                <span className="mt-1.5 h-2 w-2 rounded-full bg-[#14a39a]" />
              </button>
            );
          })}
        </div>
        {fresh.length > 0 && (
          <div className="flex items-center justify-between gap-3 bg-[#fbfcfd] px-4 py-3 text-[12px]">
            <span className="text-[#5b6b80]">{t("tapHint")}</span>
            <button type="button" onClick={() => markSeen(fresh.map((a) => a.key))} className="shrink-0 font-bold text-[#0f766e] hover:underline">{t("markAll")}</button>
          </div>
        )}
      </FloatModal>

      {toast && <Toast text={toast} />}
    </section>
  );
}

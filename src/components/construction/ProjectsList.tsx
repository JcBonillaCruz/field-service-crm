"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { money } from "@/lib/finance-period";
import { HEALTH_COLOR, Project, moneySummary, projectCode, projectProgress, shortDay, todayStr } from "@/lib/construction-projects";
import SelectMenu from "@/components/ui/SelectMenu";
import { ConstructionArt } from "@/components/AppIcons";
import { Icon, btnPri, card, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.2 · Construcción → Proyectos: cada obra con su anillo de avance, contrato, cobrado y saldo.
// Toda la tarjeta lleva al proyecto. Filtro por estado en un selector (no botones en fila).
// =====================================================================

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Ring({ pct, color }: { pct: number; color: string }) {
  const C = 2 * Math.PI * 22;
  return (
    <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true" className="shrink-0">
      <circle cx="28" cy="28" r="22" fill="none" stroke="#eef2f4" strokeWidth="7" />
      <circle cx="28" cy="28" r="22" fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 28 28)" />
      <text x="28" y="32" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#0b1f3a">{pct}%</text>
    </svg>
  );
}

export const PROJECT_FILTERS = ["open", "ready", "late", "ontime", "risk", "verylate", "stopped", "paused", "done", "cancelled", "all"];

export default function ProjectsList({ projects, needsSql, hasTemplates, initialFilter = "open" }: { projects: Project[]; needsSql: boolean; hasTemplates: boolean; initialFilter?: string }) {
  const t = useTranslations("cproj");
  const [filter, setFilter] = useState(PROJECT_FILTERS.includes(initialFilter) ? initialFilter : "open");
  const [q, setQ] = useState("");
  const fromDash = useSearchParams().get("from") === "dash"; // Paso C.6b: botón para regresar al Tablero
  const today = todayStr();

  const rows = useMemo(() => projects.map((p) => ({ p, prog: projectProgress(p, today), m: moneySummary(p) })), [projects, today]);
  const list = rows.filter(({ p, prog }) => {
    if (filter === "open" && !(p.status === "active" || p.status === "paused")) return false;
    if (filter === "late" && !(p.status === "active" && prog.late > 0)) return false;
    // Paso C.6: los mismos grupos de la dona del Tablero
    const stopped = p.status === "paused" || p.stages.some((s) => s.status === "stop");
    if (filter === "stopped" && !((p.status === "active" || p.status === "paused") && stopped)) return false;
    if (filter === "ontime" && !(p.status === "active" && !stopped && prog.late === 0)) return false;
    if (filter === "risk" && !(p.status === "active" && !stopped && prog.late >= 1 && prog.late <= 5)) return false;
    if (filter === "verylate" && !(p.status === "active" && !stopped && prog.late > 5)) return false;
    if (filter === "ready" && !rows.find((r) => r.p.id === p.id)?.m.ready.length) return false;
    if (["done", "cancelled", "paused"].includes(filter) && p.status !== filter) return false;
    const s = fold(q.trim());
    return !s || fold(`${p.name} ${p.customer_name ?? ""} ${projectCode(p.number)} ${p.reference}`).includes(s);
  });

  if (needsSql) return <section className="px-5 py-10 text-center text-[14px] text-slate-500">{t("needsSql")}</section>;

  return (
    <section className="px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {fromDash && <Link prefetch={false} href="/dashboard/construction/dashboard" className="mb-1 inline-block text-[12.5px] font-bold text-[#0f766e] hover:underline">← {t("backDash")}</Link>}
          <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("subtitle")}</p>
        </div>
        <Link prefetch={false} href="/dashboard/construction/projects/new" className={btnPri}><Icon d="M12 5v14M5 12h14" />{t("new")}</Link>
      </div>

      {projects.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-[#0f766e] sm:max-w-sm">
            <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" className="h-4 w-4 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="w-full bg-transparent text-[14px] outline-none" />
          </div>
          <div className="w-52"><SelectMenu value={filter} onChange={setFilter} ariaLabel={t("status")}
            options={PROJECT_FILTERS.map((v) => ({ value: v, label: t(`filter.${v}`) }))} /></div>
        </div>
      )}

      {projects.length === 0 && (
        <div className={`${card} mt-5 flex flex-col items-center px-6 py-12 text-center`}>
          <ConstructionArt size={72} />
          <h2 className="mt-3 text-[16px] font-bold text-[#0b1f3a]">{t("emptyTitle")}</h2>
          <p className="mt-1 max-w-md text-[13.5px] text-[#5b6b80]">{hasTemplates ? t("emptyText") : t("needTplText")}</p>
          <Link prefetch={false} href={hasTemplates ? "/dashboard/construction/projects/new" : "/dashboard/construction/templates"} className={`${btnPri} mt-5`}>
            {hasTemplates ? t("new") : t("goTemplates")}
          </Link>
        </div>
      )}

      {projects.length > 0 && list.length === 0 && <p className="mt-8 text-center text-[13.5px] text-[#5b6b80]">{t("noMatch")}</p>}

      <div className="mt-4 grid gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
        {list.map(({ p, prog, m }) => {
          const running = p.stages.find((s) => s.status === "run") ?? p.stages.find((s) => s.status === "stop") ?? p.stages.find((s) => s.status === "wait");
          const pill = p.status !== "active" ? { bg: p.status === "done" ? "#ecfdf5" : "#f1f5f9", fg: p.status === "done" ? "#047857" : p.status === "paused" ? "#c2410c" : "#475569", text: t(`ps.${p.status}`) }
            : prog.late > 0 ? { bg: prog.health === "very_late" ? "#fff1f2" : "#fff7ed", fg: prog.health === "very_late" ? "#be123c" : "#c2410c", text: t("lateDays", { n: prog.late }) }
            : { bg: "#e9f7f4", fg: "#0f766e", text: t("onTime") };
          return (
            <Link prefetch={false} key={p.id} href={`/dashboard/construction/projects/${p.id}`}
              className={`${card} flex flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)]`}>
              <div className="flex items-start gap-3">
                <Ring pct={prog.actual} color={p.status === "done" ? "#059669" : HEALTH_COLOR[prog.health]} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate text-[14.5px] font-bold text-[#0b1f3a]">{p.name}</span>
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: pill.bg, color: pill.fg }}>{pill.text}</span>
                  </div>
                  <div className="truncate text-[12.5px] text-[#5b6b80]">{[p.customer_name, projectCode(p.number)].filter(Boolean).join(" · ")}</div>
                  <div className="mt-0.5 text-[12px] text-[#5b6b80]">{shortDay(p.start_date)} → {shortDay(prog.end)}</div>
                </div>
              </div>
              {running && p.status === "active" && (
                <div className="truncate rounded-lg bg-[#f6f9fa] px-2.5 py-1.5 text-[12px] text-[#3b4c63]">
                  <b className="text-[#0b1f3a]">{t(`now.${running.status}`)}:</b> {running.name} · {running.progress}%
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 border-t border-[#eef2f4] pt-2.5">
                <div><div className={lbl}>{t("contract")}</div><div className="text-[13.5px] font-extrabold text-[#0b1f3a]">{money(p.contract_amount)}</div></div>
                <div><div className={lbl}>{t("collected")}</div><div className="text-[13.5px] font-extrabold text-[#0b1f3a]">{money(m.collected)}</div></div>
                <div><div className={lbl}>{t("balance")}</div><div className="text-[13.5px] font-extrabold text-[#0b1f3a]">{money(m.balance)}</div></div>
              </div>
              {m.ready.length > 0 && (
                <div className="flex items-center gap-2 text-[12px] font-bold text-[#0f766e]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#059669] text-white"><Icon d="m5 12 5 5 9-10" className="h-3 w-3" /></span>
                  {t("readyToCollect", { amount: money(m.readyAmount) })}
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

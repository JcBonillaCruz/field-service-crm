"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import SelectMenu from "@/components/ui/SelectMenu";
import { createClient } from "@/lib/supabase/client";
import { buildCountPdf, loadPdfBrand, openPdf } from "@/lib/count-pdf";
import { ToolLoc, ToolPerson, WorkTool } from "@/lib/work-tools";
import { MAINT_ORDER, ToolReportKind, ToolScope, buildToolReport, holderKey, loadCondInfo } from "@/lib/tool-reports";
import { CheckCircles } from "@/components/inventory/supplies/SupplyBits";
import { Btn, Modal, lbl } from "./ToolBits";

// =====================================================================
// Paso 7.6h · Reportes de herramientas → PDF (ver, descargar, imprimir)
//   Lista por persona / van / bodega / compañía · Hoja de conteo · Mantenimiento
// =====================================================================
export default function ToolReportsModal({ companyId, company, tools, locations, team, waiting, initial, onClose }: {
  companyId: string; company: string; tools: WorkTool[]; locations: ToolLoc[]; team: ToolPerson[]; waiting: Set<string>;
  initial: { place: string; cond: string; cat: string; kind?: ToolReportKind }; onClose: () => void;
}) {
  const t = useTranslations("tools");
  const locale = useLocale();
  const active = tools.filter((x) => x.is_active);
  const people = useMemo(() => {
    const m = new Map<string, WorkTool>();
    active.forEach((x) => { if (x.holder_kind !== "location") m.set(holderKey(x), x); });
    return Array.from(m.entries()).sort((a, b) => (a[1].holder_name ?? "").localeCompare(b[1].holder_name ?? ""));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tools]);

  // Lo que se tenía filtrado en la pantalla se vuelve el punto de partida
  const startScope: ToolScope = initial.place.startsWith("loc:") ? "loc" : initial.place !== "all" ? "person" : "company";
  const [kind, setKind] = useState<ToolReportKind>(initial.kind ?? (initial.cond !== "all" && MAINT_ORDER.includes(initial.cond as never) ? "maint" : "list"));
  const [scope, setScope] = useState<ToolScope>(startScope);
  const [locId, setLocId] = useState(initial.place.startsWith("loc:") ? initial.place.slice(4) : locations[0]?.id ?? "");
  const [person, setPerson] = useState(startScope === "person" ? initial.place : people[0]?.[0] ?? "");
  const [costs, setCosts] = useState(false);
  const hasFilters = initial.cond !== "all" || initial.cat !== "all";
  const [useFilters, setUseFilters] = useState(hasFilters);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const opts = {
    kind, scope, target: scope === "loc" ? locId : scope === "person" ? person : "", costs: kind !== "count" && costs,
    ...(useFilters ? { cond: kind === "maint" && !MAINT_ORDER.includes(initial.cond as never) ? "all" : initial.cond, cat: initial.cat } : {}),
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale.startsWith("es") ? "es-US" : "en-US", { month: "short", day: "numeric", year: "numeric" });
  const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
  const tt = (k: string, v?: Record<string, string | number>) => t(k as never, v as never);
  const preview = buildToolReport(opts, { tools, locations, team, waiting, company }, tt, { day, money });
  const count = Number(preview.meta.find(([k]) => k === t("rep.mTools"))?.[1] ?? 0);
  const ready = (scope !== "loc" || !!locId) && (scope !== "person" || !!person);

  async function make() {
    setBusy(true); setError("");
    try {
      const condInfo = kind === "maint" ? await loadCondInfo(createClient(), companyId, active.filter((x) => MAINT_ORDER.includes(x.condition))) : undefined;
      const input = buildToolReport(opts, { tools, locations, team, waiting, condInfo, company }, tt, { day, money });
      const brand = await loadPdfBrand(companyId).catch(() => null);
      const bytes = await buildCountPdf({ ...input, design: brand?.design, logoBytes: brand?.logoBytes, logoPng: brand?.logoPng });
      const scopeName = scope === "loc" ? locations.find((l) => l.id === locId)?.name : scope === "person" ? people.find(([k]) => k === person)?.[1].holder_name : company;
      const slug = `${t(`rep.file.${kind}`)}-${scopeName ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-");
      openPdf(bytes, `${slug || "tools"}.pdf`);
    } catch { setError(t("rep.eGen")); }
    setBusy(false);
  }

  const sw = (on: boolean, set: (v: boolean) => void, label: string, hint?: string) => (
    <button type="button" role="switch" aria-checked={on} onClick={() => set(!on)} className="flex items-center gap-3 py-1 text-left">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
      <span className="min-w-0"><span className="block text-[14.5px] text-slate-700">{label}</span>{hint && <span className="block text-[12.5px] text-slate-500">{hint}</span>}</span>
    </button>
  );

  const kindHelp: Record<ToolReportKind, string> = { list: t("rep.kListHint"), count: t("rep.kCountHint"), maint: t("rep.kMaintHint") };

  return (
    <Modal title={t("rep.title")} onClose={onClose}
      footer={<>
        {error && <p role="alert" className="mr-auto text-[13px] text-red-600">{error}</p>}
        <Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn>
        <Btn onClick={make} disabled={busy || !ready || count === 0}>{busy ? t("rep.making") : t("rep.make")}</Btn>
      </>}>
      <div className="space-y-5">
        <div>
          <p className={lbl}>{t("rep.what")}</p>
          <CheckCircles value={kind} onChange={setKind} options={[
            { value: "list", label: t("rep.kList"), color: "#0f766e" },
            { value: "count", label: t("rep.kCount"), color: "#2563eb" },
            { value: "maint", label: t("rep.kMaint"), color: "#be123c" },
          ]} />
          <p className="mt-1.5 text-[12.5px] text-slate-500">{kindHelp[kind]}</p>
        </div>

        <div>
          <p className={lbl}>{t("rep.ofWhat")}</p>
          <CheckCircles value={scope} onChange={setScope} options={[
            { value: "company", label: t("rep.sCompany"), color: "#0b1f3a" },
            { value: "loc", label: t("rep.sLoc"), color: "#0f766e", disabled: !locations.length },
            { value: "person", label: t("rep.sPerson"), color: "#2563eb", disabled: !people.length, hint: people.length ? undefined : t("rep.noPeople") },
          ]} />
          {scope === "loc" && (
            <div className="mt-2.5 sm:max-w-sm"><SelectMenu ariaLabel={t("rep.sLoc")} value={locId} onChange={setLocId}
              options={locations.map((l) => ({ value: l.id, label: `${l.name} · ${l.kind === "van" ? t("van") : t("warehouse")}` }))} /></div>
          )}
          {scope === "person" && (
            <div className="mt-2.5 sm:max-w-sm"><SelectMenu ariaLabel={t("rep.sPerson")} value={person} onChange={setPerson}
              options={people.map(([k, x]) => ({ value: k, label: `${x.holder_name ?? "—"}${x.holder_kind === "person" ? ` · ${t("noApp")}` : ""}` }))} /></div>
          )}
        </div>

        <div className="space-y-1">
          {kind !== "count" && sw(costs, setCosts, t("rep.withCosts"), t("rep.withCostsHint"))}
          {hasFilters && sw(useFilters, setUseFilters, t("rep.useFilters"),
            [initial.cond !== "all" ? t(`cond.${initial.cond}` as never) : "", initial.cat !== "all" ? initial.cat : ""].filter(Boolean).join(" · "))}
        </div>

        <p className={`rounded-xl px-3.5 py-2.5 text-[13.5px] ${count ? "bg-[#f4faf8] text-[#0b1f3a]" : "bg-amber-50 text-amber-800"}`}>
          {count ? t("rep.willHave", { n: count }) : t("rep.nothing")}
          {kind === "count" && count > 0 && <span className="text-slate-500"> · {t("rep.landscape")}</span>}
        </p>
      </div>
    </Modal>
  );
}

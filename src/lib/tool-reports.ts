import type { SupabaseClient } from "@supabase/supabase-js";
import type { CountPdfCol, CountPdfInput, CountPdfRow } from "@/lib/count-pdf";
import { NEEDS_ATTENTION, ToolCondition, ToolEvent, ToolLoc, ToolPerson, WorkTool, spotText } from "@/lib/work-tools";

// =====================================================================
// Paso 7.6h · Reportes de herramientas (PDF real, mismo diseño que los de inventario)
//   · Lista: por persona, por van/carro, por bodega o de toda la compañía (vertical, letra pequeña)
//   · Hoja de conteo para contar a mano (horizontal, con casillas para escribir)
//   · Mantenimiento: con falla, necesitan mantenimiento, en reparación, perdidas, solo para partes y reparadas
// =====================================================================
export type ToolReportKind = "list" | "count" | "maint";
export type ToolScope = "company" | "loc" | "person";
export type ToolReportOpts = {
  kind: ToolReportKind; scope: ToolScope;
  target: string;          // scope loc → id de la bodega/van · scope person → "member:<uid>" o "person:<nombre>"
  costs: boolean;          // lista: incluir costo de compra
  cond?: string; cat?: string; // filtros de la pantalla (opcional)
};
type T = (k: string, v?: Record<string, string | number>) => string;
type Fmt = { day: (iso: string) => string; money: (n: number) => string };

export const MAINT_ORDER: ToolCondition[] = ["failing", "needs_maintenance", "in_repair", "lost", "parts_only", "repaired"];
export const holderKey = (x: Pick<WorkTool, "holder_kind" | "holder_user_id" | "holder_name">) => `${x.holder_kind}:${x.holder_user_id ?? x.holder_name ?? ""}`;
const BAD: ToolCondition[] = ["failing", "lost"];

// Lo último que se dijo de la condición actual de cada herramienta (qué pasó, quién y cuándo)
export type CondInfo = { note: string; who: string; at: string };
export async function loadCondInfo(sb: SupabaseClient, companyId: string, tools: WorkTool[]): Promise<Map<string, CondInfo>> {
  const out = new Map<string, CondInfo>();
  const ids = tools.map((x) => x.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from("work_tool_events").select("tool_id, condition, note, actor_name, created_at, confirm_condition, confirm_note, confirmed_by_name, confirmed_at")
      .eq("company_id", companyId).in("tool_id", ids.slice(i, i + 200)).order("created_at", { ascending: false }).limit(5000);
    for (const e of (data ?? []) as (ToolEvent & { tool_id: string })[]) {
      if (out.has(e.tool_id)) continue;
      const tool = tools.find((x) => x.id === e.tool_id);
      if (!tool) continue;
      if (e.confirm_condition === tool.condition && e.confirmed_at) out.set(e.tool_id, { note: e.confirm_note ?? "", who: e.confirmed_by_name ?? "", at: e.confirmed_at });
      else if (e.condition === tool.condition && (e.note || e.kind === "condition")) out.set(e.tool_id, { note: e.note ?? "", who: e.actor_name ?? "", at: e.created_at });
    }
  }
  return out;
}

export function buildToolReport(o: ToolReportOpts, d: {
  tools: WorkTool[]; locations: ToolLoc[]; team: ToolPerson[]; waiting: Set<string>; condInfo?: Map<string, CondInfo>; company: string;
}, t: T, f: Fmt): Omit<CountPdfInput, "design" | "logoBytes" | "logoPng"> {
  const C = (label: string, w: number, align?: "right" | "center"): CountPdfCol => ({ label, w, ...(align ? { align } : {}) });
  const loc = (id: string | null) => d.locations.find((l) => l.id === id);
  const kindWord = (l?: ToolLoc) => (l?.kind === "van" ? t("van") : t("warehouse"));
  const cond = (c: string) => t(`cond.${c}`);
  const brandModel = (x: WorkTool) => [x.brand, x.model].filter(Boolean).join(" ");
  const ids = (x: WorkTool) => [x.serial, x.barcode].filter(Boolean).join(" · ");
  const whereOf = (x: WorkTool) => x.holder_kind === "location"
    ? [loc(x.location_id)?.name ?? "—", spotText(x)].filter(Boolean).join(" · ")
    : `${x.holder_name ?? "—"}${x.holder_kind === "person" ? ` (${t("noApp")})` : ""}`;

  // ---- Qué herramientas entran ----
  let list = d.tools.filter((x) => x.is_active);
  if (o.scope === "loc") list = list.filter((x) => x.holder_kind === "location" && x.location_id === o.target);
  if (o.scope === "person") list = list.filter((x) => x.holder_kind !== "location" && holderKey(x) === o.target);
  if (o.cond && o.cond !== "all") list = list.filter((x) => x.condition === o.cond);
  if (o.cat && o.cat !== "all") list = list.filter((x) => (x.category ?? "") === o.cat);
  if (o.kind === "maint") list = list.filter((x) => MAINT_ORDER.includes(x.condition));
  const bySpot = (a: WorkTool, b: WorkTool) => {
    const sa = spotText(a), sb = spotText(b);
    return (sa ? 0 : 1) - (sb ? 0 : 1) || sa.localeCompare(sb, undefined, { numeric: true }) || a.name.localeCompare(b.name);
  };
  list.sort(bySpot);

  // ---- Encabezado ----
  const l = o.scope === "loc" ? loc(o.target) : undefined;
  const who = o.scope === "person" ? d.tools.find((x) => holderKey(x) === o.target) : undefined;
  const lead = l?.assigned_user_id ? d.team.find((p) => p.user_id === l.assigned_user_id)?.full_name : undefined;
  const scopeLabel = o.scope === "company" ? t("rep.allCompany") : o.scope === "loc" ? `${l?.name ?? "—"} · ${kindWord(l)}` : `${who?.holder_name ?? "—"}`;
  const meta: [string, string][] = [[t("rep.mScope"), scopeLabel], [t("rep.mDate"), f.day(new Date().toISOString())], [t("rep.mTools"), String(list.length)]];
  if (l?.kind === "van") meta.push([t("rep.mLead"), lead ?? "—"]);
  if (who?.holder_kind === "person" && who.holder_phone) meta.push([t("phone"), who.holder_phone]);
  if (o.cond && o.cond !== "all") meta.push([t("condition"), cond(o.cond)]);
  if (o.cat && o.cat !== "all") meta.push([t("category"), o.cat]);
  const base = { company: d.company, meta, footer: `BrightPro · ${d.company}`, page: (n: number, total: number) => t("rep.page", { n, total }) };
  const sinceTxt = (x: WorkTool) => `${f.day(x.since)}${d.waiting.has(x.id) ? ` · ${t("rep.notConfirmed")}` : ""}`;

  // ================= Hoja de conteo (horizontal, cuadrícula para escribir) =================
  if (o.kind === "count") {
    const groupOrder = (x: WorkTool) => (x.holder_kind === "location" ? `0${loc(x.location_id)?.name ?? ""}` : `1${x.holder_name ?? ""}`);
    const rows = [...list].sort((a, b) => groupOrder(a).localeCompare(groupOrder(b)) || bySpot(a, b));
    const showWhere = o.scope === "company" || rows.some((x) => spotText(x));
    return {
      ...base, orientation: "landscape", title: t("rep.countTitle"), subtitle: t("rep.countSub"),
      columns: [C("#", 3, "center"), C(t("rep.cTool"), 24), C(t("rep.cIds"), 13), ...(showWhere ? [C(o.scope === "company" ? t("rep.cShouldBe") : t("rep.cSpot"), 16)] : []),
        C(t("rep.cCondNow"), 10), { label: t("rep.cThere"), w: 5, box: true }, { label: t("rep.cCondFound"), w: 9, box: true }, { label: t("rep.cNotes"), w: 16, box: true }],
      rows: rows.map((x, i) => ({ cells: [String(i + 1), [x.name, brandModel(x)].filter(Boolean).join(" · "), ids(x),
        ...(showWhere ? [o.scope === "company" ? whereOf(x) : spotText(x)] : []), cond(x.condition), "", "", ""] })),
      note: t("rep.countNote"), sign: [t("rep.sCounted"), t("rep.sChecked"), t("rep.sDate")],
    };
  }

  const attention = list.filter((x) => NEEDS_ATTENTION.includes(x.condition)).length;
  const valueOf = (xs: WorkTool[]) => xs.reduce((a, x) => a + (x.purchase_cost ?? 0), 0);
  const condTone = (c: ToolCondition) => (BAD.includes(c) ? "neg" as const : null);

  // ================= Mantenimiento =================
  if (o.kind === "maint") {
    const info = d.condInfo ?? new Map<string, CondInfo>();
    const n = (c: ToolCondition) => list.filter((x) => x.condition === c).length;
    return {
      ...base, orientation: "portrait", title: t("rep.maintTitle"), subtitle: t("rep.maintSub"), columns: [], rows: [],
      summary: [[cond("failing"), String(n("failing")), n("failing") ? "neg" : null], [cond("needs_maintenance"), String(n("needs_maintenance")), null],
        [cond("in_repair"), String(n("in_repair")), null], [cond("repaired"), String(n("repaired")), null]],
      // Las 3 principales salen siempre (aunque estén vacías); las demás solo si hay
      sections: MAINT_ORDER.filter((c) => ["failing", "needs_maintenance", "in_repair"].includes(c) || list.some((x) => x.condition === c)).map((c) => {
        const xs = list.filter((x) => x.condition === c);
        const rows: CountPdfRow[] = xs.map((x, i) => {
          const ci = info.get(x.id);
          return { cells: [String(i + 1), x.name, ids(x), whereOf(x), f.day(ci?.at ?? x.since), ci?.note || "—", ci?.who || "—", ...(o.costs ? [x.purchase_cost == null ? "—" : f.money(x.purchase_cost)] : [])],
            ...(BAD.includes(c) ? { alert: "red" as const } : {}) };
        });
        return { heading: cond(c), empty: t("rep.none"), rows,
          columns: [C("#", 3, "center"), C(t("rep.cTool"), 18), C(t("rep.cIds"), 11), C(t("rep.cWhere"), 15), C(t("rep.cSinceCond"), 8), C(t("rep.cWhat"), 24), C(t("rep.cReported"), 11), ...(o.costs ? [C(t("rep.cCost"), 8, "right")] : [])] };
      }),
      note: t("rep.maintNote"), sign: [t("rep.sPrepared"), t("rep.sReviewed"), t("rep.sDate")],
    };
  }

  // ================= Lista de herramientas =================
  const summary: CountPdfInput["summary"] = [
    [t("kpi.all"), String(list.length), null],
    ...(o.scope === "company" ? [[t("kpi.stored"), String(list.filter((x) => x.holder_kind === "location").length), null], [t("kpi.out"), String(list.filter((x) => x.holder_kind !== "location").length), null]] as [string, string, null][] : []),
    [t("kpi.attention"), String(attention), attention ? "neg" : null],
    ...(o.costs ? [[t("rep.value"), f.money(valueOf(list)), null]] as [string, string, null][] : []),
  ];
  const cost = (x: WorkTool) => (o.costs ? [x.purchase_cost == null ? "—" : f.money(x.purchase_cost)] : []);
  const costCol = o.costs ? [C(t("rep.cCost"), 8, "right")] : [];
  const atLoc = (xs: WorkTool[]) => ({
    columns: [C("#", 3, "center"), C(t("rep.cTool"), 20), C(t("category"), 10), C(t("rep.cBrand"), 12), C(t("rep.cIds"), 12), C(t("rep.cSpot"), 13), C(t("condition"), 10), ...costCol],
    rows: xs.map((x, i): CountPdfRow => ({ cells: [String(i + 1), x.name, x.category ?? "", brandModel(x), ids(x), spotText(x) || "—", cond(x.condition), ...cost(x)],
      tone: [null, null, null, null, null, null, condTone(x.condition), null], ...(BAD.includes(x.condition) ? { alert: "red" as const } : {}) })),
  });
  const withPerson = (xs: WorkTool[]) => ({
    columns: [C("#", 3, "center"), C(t("rep.cTool"), 20), C(t("category"), 10), C(t("rep.cBrand"), 12), C(t("rep.cIds"), 12), C(t("rep.cSince"), 13), C(t("condition"), 10), ...costCol],
    rows: xs.map((x, i): CountPdfRow => ({ cells: [String(i + 1), x.name, x.category ?? "", brandModel(x), ids(x), sinceTxt(x), cond(x.condition), ...cost(x)],
      tone: [null, null, null, null, null, d.waiting.has(x.id) ? "neg" : null, condTone(x.condition), null], ...(BAD.includes(x.condition) ? { alert: "red" as const } : {}) })),
  });
  const title = o.scope === "company" ? t("rep.listCompany") : o.scope === "loc" ? (l?.kind === "van" ? t("rep.listVan") : t("rep.listWarehouse")) : t("rep.listPerson");
  const head = { ...base, orientation: "portrait" as const, title, subtitle: t("rep.listSub"), summary };

  if (o.scope === "loc") { const x = atLoc(list); return { ...head, ...x, note: undefined, sign: [t("rep.sPrepared"), t("rep.sReviewed"), t("rep.sDate")] }; }
  if (o.scope === "person") { const x = withPerson(list); return { ...head, ...x, note: t("rep.personNote"), sign: [t("rep.sDelivered"), t("rep.sReceived"), t("rep.sDate")] }; }

  // Toda la compañía: una sección por bodega/van y otra por cada persona que tiene herramientas
  const sections: NonNullable<CountPdfInput["sections"]> = [];
  for (const lc of d.locations) {
    const xs = list.filter((x) => x.holder_kind === "location" && x.location_id === lc.id);
    if (xs.length) sections.push({ heading: `${lc.name} · ${kindWord(lc)}`, ...atLoc(xs) });
  }
  const orphan = list.filter((x) => x.holder_kind === "location" && !loc(x.location_id));
  if (orphan.length) sections.push({ heading: t("rep.noPlace"), ...atLoc(orphan) });
  const people = Array.from(new Set(list.filter((x) => x.holder_kind !== "location").map(holderKey)));
  people.map((k) => list.filter((x) => holderKey(x) === k)).sort((a, b) => (a[0].holder_name ?? "").localeCompare(b[0].holder_name ?? ""))
    .forEach((xs) => sections.push({ heading: `${xs[0].holder_name ?? "—"}${xs[0].holder_kind === "person" ? ` · ${t("noApp")}` : ""}`, ...withPerson(xs) }));
  return { ...head, columns: [], rows: [], sections, sign: [t("rep.sPrepared"), t("rep.sReviewed"), t("rep.sDate")] };
}

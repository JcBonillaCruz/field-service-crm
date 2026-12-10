// =====================================================================
// Paso C.11b · Material por etapa del proyecto (solo dueño y manager)
//   · Escrito a mano o de un recibo escaneado:
//       "initial" = Material inicial → detalle de lo que ya va en el costo estimado de material (no suma al gastado)
//       "new"     = Gasto nuevo     → su gasto real en Gastos (proyecto + etapa) → suma en Costo vs. presupuesto
//   · Del inventario: al "Sacar" se descuenta de la bodega; lo sacado suma al gastado de la etapa.
// =====================================================================

export type StageMat = {
  id: string; stage_id: string; item_id: string | null; name: string; unit: string; qty: number; unit_cost: number; used_qty: number;
  kind: "initial" | "new"; expense_id: string | null; vendor: string; position: number;
};
export const SMAT_COLS = "id, stage_id, item_id, name, unit, qty, unit_cost, used_qty, kind, expense_id, vendor, position";
const str = (v: unknown) => (v == null ? "" : String(v));
export const normalizeStageMat = (r: Record<string, unknown>): StageMat => ({
  id: str(r.id), stage_id: str(r.stage_id), item_id: r.item_id ? str(r.item_id) : null, name: str(r.name), unit: str(r.unit),
  qty: Number(r.qty) || 0, unit_cost: Number(r.unit_cost) || 0, used_qty: Number(r.used_qty) || 0,
  kind: r.kind === "initial" ? "initial" : "new", expense_id: r.expense_id ? str(r.expense_id) : null, vendor: str(r.vendor), position: Number(r.position) || 0,
});
const r2 = (n: number) => Math.round(n * 100) / 100;

// Lo que ya salió de la bodega, por etapa (suma al gastado de esa etapa)
export function invCostByStage(mats: StageMat[]) {
  const m = new Map<string, number>();
  mats.forEach((x) => { if (x.item_id && x.used_qty > 0) m.set(x.stage_id, r2((m.get(x.stage_id) ?? 0) + x.used_qty * x.unit_cost)); });
  return m;
}
// Cuánto del material inicial ya está detallado (todo el proyecto)
export const initialDetailedAll = (mats: StageMat[]) => r2(mats.filter((x) => !x.item_id && x.kind === "initial").reduce((a, x) => a + x.qty * x.unit_cost, 0));

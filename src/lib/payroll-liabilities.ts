import type { SupabaseClient } from "@supabase/supabase-js";

// Paso N.1a · "Impuestos y descuentos por pagar": lo que se le quitó a la gente y todavía no se entrega (gobierno, seguro…).
export type Liability = {
  id: string; side: "employee" | "employer"; code: string; name: string; amount: number; period_from: string; period_to: string;
  settled_on: string | null; settled_mode: string | null; settled_by_name: string | null;
};
export type LiabLine = { key: string; code: string; name: string; employee: number; employer: number; amount: number; ids: string[]; settled_on: string | null; settled_mode: string | null };
export type LiabGroup = { key: string; from: string; to: string; amount: number; lines: LiabLine[] };

const COLS = "id, side, code, name, amount, period_from, period_to, settled_on, settled_mode, settled_by_name";
// Todo lo que se debe + lo último que se marcó pagado (para poder deshacerlo). Sin el SQL N.1a: nada.
export async function loadLiabilities(sb: SupabaseClient, companyId: string): Promise<Liability[]> {
  const out: Liability[] = [];
  for (let i = 0; i < 20; i++) {
    const r = await sb.from("payroll_liabilities").select(COLS).eq("company_id", companyId).is("settled_on", null).order("period_from").order("id").range(i * 1000, i * 1000 + 999);
    if (r.error) return [];
    out.push(...((r.data ?? []) as Liability[]));
    if ((r.data ?? []).length < 1000) break;
  }
  const paid = await sb.from("payroll_liabilities").select(COLS).eq("company_id", companyId).not("settled_on", "is", null).order("settled_on", { ascending: false }).order("id").limit(300);
  return [...out, ...((paid.data ?? []) as Liability[])].map((x) => ({ ...x, amount: Number(x.amount) || 0 }));
}

const r2 = (v: number) => Math.round(v * 100) / 100;
// Por periodo de nómina y, adentro, por concepto (empleado + empresa juntos)
export function groupLiabilities(list: Liability[]): LiabGroup[] {
  const groups = new Map<string, LiabGroup>();
  for (const x of list) {
    const gk = `${x.period_from}|${x.period_to}`;
    const g = groups.get(gk) ?? { key: gk, from: x.period_from, to: x.period_to, amount: 0, lines: [] };
    groups.set(gk, g);
    const lk = `${["ss", "medicare", "federal", "state"].includes(x.code) ? x.code : `${x.code}:${x.name.trim().toLowerCase()}`}|${x.settled_on ?? ""}|${x.settled_mode ?? ""}`;
    let l = g.lines.find((y) => y.key === lk);
    if (!l) { l = { key: lk, code: x.code, name: x.name, employee: 0, employer: 0, amount: 0, ids: [], settled_on: x.settled_on, settled_mode: x.settled_mode }; g.lines.push(l); }
    l[x.side] = r2(l[x.side] + x.amount); l.amount = r2(l.amount + x.amount); l.ids.push(x.id);
    g.amount = r2(g.amount + x.amount);
  }
  const order = ["ss", "medicare", "federal", "state"];
  const at = (c: string) => (order.indexOf(c) + 1 || 9);
  return Array.from(groups.values()).sort((a, b) => a.from.localeCompare(b.from)).map((g) => ({ ...g, lines: g.lines.sort((a, b) => at(a.code) - at(b.code) || a.name.localeCompare(b.name)) }));
}

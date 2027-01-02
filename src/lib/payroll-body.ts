import { PayRow, hoursOf } from "@/lib/payroll";
import type { Due } from "@/lib/payroll-net";

// Paso N.1b · Lo que se guarda de un pago: la cuenta (bruto, descuentos, daños, neto, parte de la empresa)
// y de dónde salió (horas, trabajos, salario, bono), para que el recibo diga siempre lo mismo aunque cambien las tarifas.
export type DetailLine = { k: "reg" | "ot" | "job" | "pct" | "salary" | "bonus" | "hand"; type?: string | null; qty?: number; rate?: number | null; amount: number };
const r2 = (v: number) => Math.round(v * 100) / 100;
export function detailOf(r: PayRow, due: Due, bonus: number): { lines: DetailLine[] } {
  const lines: DetailLine[] = [], b = r.basisSpec;
  if (r.calculated > 0) {
    if (b.k === "hourly") {
      const ot = b.ot > 0 ? r2((b.ot / 60) * b.otRate) : 0;
      lines.push({ k: "reg", qty: hoursOf(b.reg), rate: b.rate, amount: r2(r.calculated - ot) });
      if (ot > 0) lines.push({ k: "ot", qty: hoursOf(b.ot), rate: b.otRate, amount: ot });
    } else if (b.k === "salary") lines.push({ k: "salary", rate: b.rate, amount: r.calculated });
    else if (r.jobs.length) {
      // Trabajos juntos por tipo y forma de pago (fijo o %)
      const g = new Map<string, DetailLine>();
      for (const j of r.jobs) {
        const h = j.howSpec, pct = h?.k === "pct" ? h.pct : h?.k === "rule" && h.kind !== "fixed" ? h.amount : null;
        const key = `${j.type ?? ""}|${pct ?? "f"}|${pct == null ? j.cost : ""}`, x = g.get(key);
        if (x) { x.qty = (x.qty ?? 0) + 1; x.amount = r2(x.amount + j.cost); } else g.set(key, { k: pct == null ? "job" : "pct", type: j.type, qty: 1, rate: pct ?? j.cost, amount: j.cost });
      }
      lines.push(...Array.from(g.values()).filter((l) => l.amount > 0));
    }
  }
  if (bonus > 0) lines.push({ k: "bonus", amount: bonus });
  if (!lines.length) lines.push({ k: "hand", amount: due.gross });
  return { lines };
}

export const payBody = (r: PayRow, due: Due, x: { bonus?: number; kind?: "regular" | "off" | "bonus"; ref?: string; notes?: string } = {}) => ({
  user_id: r.user_id, name: r.name, pay_type: r.payType ?? "", rate: r.rate,
  hours: x.kind === "bonus" ? 0 : hoursOf(r.minutes), overtime_hours: x.kind === "bonus" ? 0 : hoursOf(r.otMinutes), jobs: x.kind === "bonus" ? 0 : r.jobCount, calculated: r.calculated, covered: r.covered,
  gross: due.gross, amount: due.net, deductions: due.items, damages: due.damageLines, employer_items: due.employerItems, bonus: x.bonus ?? 0,
  reference: x.ref ?? "", notes: x.notes ?? "", detail: detailOf(r, due, x.bonus ?? 0),
});

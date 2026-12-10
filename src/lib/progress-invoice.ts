// =====================================================================
// Paso C.3 · Factura de avance (pantalla 6 del diseño aprobado)
// La factura es la de siempre (misma plantilla PDF). Solo se agrega el bloque "Project progress":
//   cada pago con su círculo (check verde = pagado · número teal = esta factura · gris = pendiente)
//   y debajo sus etapas con cuadritos check; luego el resumen del contrato.
// Se guarda una FOTO del avance en sales_docs.progress al crear la factura (lo que vio el cliente).
// =====================================================================
import type { Project, PayRow } from "@/lib/construction-projects";
import { paymentRows, actualPct, projectCode } from "@/lib/construction-projects";

export type SnapStage = { n: number; name: string; status: "wait" | "run" | "stop" | "done"; progress: number; done_at: string | null };
export type SnapPayment = { id: string; n: number; percent: number; amount: number; sign: boolean; paid_at: string | null; paid_amount: number; stages: SnapStage[] };
export type ProgressSnap = {
  v: 1; code: string; name: string; pct: number; current: string; contract: number; change_orders: number; payments: SnapPayment[];
};

export function buildProgressSnap(p: Project, current: string): ProgressSnap {
  const rows = paymentRows(p);
  return {
    v: 1, code: projectCode(p.number), name: p.name, pct: actualPct(p.stages), current, contract: p.contract_amount, change_orders: p.change_orders_total,
    payments: rows.map((r) => ({
      id: r.id, n: r.n, percent: r.percent, amount: r.amount, sign: r.stageIdx == null, paid_at: r.paid_at, paid_amount: r.paid_amount,
      stages: r.stageIdx == null ? [] : p.stages.slice(r.stageFrom, r.stageTo + 1).map((s, k) => ({
        n: r.stageFrom + k + 1, name: s.name, status: s.status, progress: s.status === "done" ? 100 : s.progress, done_at: s.done_at,
      })),
    })),
  };
}

// Lo que se manda al SQL para escribir el renglón de la factura
export function invoiceArgs(p: Project, r: PayRow) {
  const list = r.stageIdx == null ? [] : p.stages.slice(r.stageFrom, r.stageTo + 1);
  const range = r.stageIdx == null ? "" : r.stageFrom === r.stageTo ? `${r.stageTo + 1}` : `${r.stageFrom + 1}–${r.stageTo + 1}`;
  return {
    p_project: p.id, p_payment: r.id, p_amount: r.amount, p_n: r.n, p_count: p.payments.length, p_percent: r.percent,
    p_range: range, p_stages: list.map((s) => s.name).join(", "), p_progress: buildProgressSnap(p, r.id),
  };
}

export const isSnap = (v: unknown): v is ProgressSnap =>
  !!v && typeof v === "object" && (v as ProgressSnap).v === 1 && Array.isArray((v as ProgressSnap).payments);

// ---------- Textos (idioma del cliente) ----------
type Lang = "en" | "es";
const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MON_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dd = (s: string | null, lang: Lang, year = true) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return "";
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return lang === "es" ? `${d} ${MON_ES[m - 1]}${year ? ` ${y}` : ""}` : `${MON_EN[m - 1]} ${d}${year ? `, ${y}` : ""}`;
};
const PX = {
  en: {
    title: (pct: number) => `PROJECT PROGRESS · ${pct}% COMPLETE`, pay: (n: number, pct: number) => `Payment ${n} · ${pct}%`,
    onSign: "On contract signing", thisInv: "This invoice", paid: (d: string) => (d ? `Paid ${d}` : "Paid"),
    allDone: "All stages complete", inProgress: "In progress", pending: "Pending", stage: "Stage", stages: (ns: number[]) => (ns.length > 1 ? `Stages ${ns[0]}–${ns[ns.length - 1]}` : `Stage ${ns[0] ?? ""}`),
    summary: "CONTRACT SUMMARY", original: "Original contract", co: "Approved change orders", revised: "Revised contract",
    prev: "Previously paid", thisLine: "This invoice", after: "Balance after this payment",
    remaining: (t: string) => `Remaining: ${t}`, remPay: (n: number, pct: number, a: string) => `Payment ${n} (${pct}%) ${a}`,
  },
  es: {
    title: (pct: number) => `AVANCE DEL PROYECTO · ${pct}% TERMINADO`, pay: (n: number, pct: number) => `Pago ${n} · ${pct}%`,
    onSign: "Al firmar el contrato", thisInv: "Esta factura", paid: (d: string) => (d ? `Pagado ${d}` : "Pagado"),
    allDone: "Todas las etapas terminadas", inProgress: "En curso", pending: "Pendiente", stage: "Etapa", stages: (ns: number[]) => (ns.length > 1 ? `Etapas ${ns[0]}–${ns[ns.length - 1]}` : `Etapa ${ns[0] ?? ""}`),
    summary: "RESUMEN DEL CONTRATO", original: "Contrato original", co: "Órdenes de cambio aprobadas", revised: "Contrato actual",
    prev: "Pagado antes", thisLine: "Esta factura", after: "Saldo después de este pago",
    remaining: (t: string) => `Falta: ${t}`, remPay: (n: number, pct: number, a: string) => `Pago ${n} (${pct}%) ${a}`,
  },
};

export type ViewStep = {
  key: string; n: number; title: string; amount: number; state: "paid" | "now" | "wait"; status: string; last: boolean;
  stages: { label: string; name: string; note: string; state: "done" | "run" | "wait" }[];
};
// Lo que se dibuja (igual en pantalla y en el PDF)
export function progressView(s: ProgressSnap, lang: Lang, thisAmount: number) {
  const T = PX[lang];
  const steps: ViewStep[] = s.payments.map((p, i) => {
    const state: ViewStep["state"] = p.id === s.current ? "now" : p.paid_at ? "paid" : "wait";
    const allDone = p.stages.every((x) => x.status === "done");
    const anyRun = p.stages.some((x) => x.status !== "wait");
    const status = state === "paid" ? T.paid(dd(p.paid_at, lang))
      : state === "now" ? (p.sign ? T.onSign : allDone ? T.allDone : T.inProgress)
        : anyRun ? T.inProgress : T.pending;
    return {
      key: p.id, n: p.n, title: `${T.pay(p.n, p.percent)} · ${state === "now" ? T.thisInv : p.sign ? T.onSign : T.stages(p.stages.map((x) => x.n))}`,
      amount: state === "now" ? thisAmount : p.amount, state, status, last: i === s.payments.length - 1,
      stages: p.stages.map((x) => ({
        label: `${T.stage} ${x.n} ·`, name: x.name,
        note: x.status === "done" ? dd(x.done_at, lang, false) : x.status === "wait" ? "" : `${x.progress}%`,
        state: x.status === "done" ? "done" : x.status === "wait" ? "wait" : "run",
      })),
    };
  });
  const prev = Math.round(s.payments.filter((p) => p.id !== s.current && p.paid_at).reduce((a, p) => a + (p.paid_amount || p.amount), 0) * 100) / 100;
  const revised = Math.round((s.contract + s.change_orders) * 100) / 100;
  const after = Math.max(0, Math.round((revised - prev - thisAmount) * 100) / 100);
  const rest = s.payments.filter((p) => p.id !== s.current && !p.paid_at);
  return { T, steps, prev, revised, after, rest, title: T.title(s.pct) };
}
export const remainingText = (v: ReturnType<typeof progressView>, fmt: (n: number) => string) =>
  v.rest.length ? v.T.remaining(v.rest.map((p) => v.T.remPay(p.n, p.percent, fmt(p.amount))).join(" · ")) : "";

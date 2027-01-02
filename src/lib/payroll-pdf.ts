import { PdfBlock, PdfDoc, PdfRow, pdfFileName } from "@/lib/report-pdf";
import type { PayRun, SavedPay } from "@/lib/payroll-settings";
import { grossPaid } from "@/lib/payroll-settings";
import type { DetailLine } from "@/lib/payroll-body";
import { dedCode } from "@/lib/payroll-net";

// =====================================================================
// Paso N.1b · PDFs de nómina: recibo de pago, resumen, detalle por persona y subcontratistas.
// Salen de lo guardado en cada pago (no se recalcula nada). Sirven en el navegador y en el servidor (correo).
// =====================================================================
export type DocL = {
  t: (k: string, v?: Record<string, string | number>) => string; lang: "en" | "es"; money: (v: number | null | undefined) => string;
  date: (d: string) => string; pay: (m: string) => string; company: string; logo: string | null; address?: string; noBrand?: boolean;
};
const r2 = (v: number) => Math.round(v * 100) / 100;
const sum = <T,>(l: T[], f: (x: T) => number) => r2(l.reduce((a, x) => a + f(x), 0));
const isSub = (p: Pick<SavedPay, "worker_type">) => p.worker_type === "subcontractor";
export const payOrder = (a: SavedPay, b: SavedPay) => a.paid_on.localeCompare(b.paid_on) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
const KNOWN = ["ss", "medicare", "federal", "state"];

export function stubPdf(p: SavedPay, yearPays: SavedPay[], L: DocL): PdfDoc {
  const { t, money } = L, neg = (v: number) => (v > 0 ? `-${money(v)}` : "-");
  // Acumulado del año hasta este pago
  const upto = yearPays.filter((x) => x.user_id === p.user_id && x.paid_on.slice(0, 4) === p.paid_on.slice(0, 4) && payOrder(x, p) <= 0);
  const gross = grossPaid(p), sub = isSub(p), year = p.paid_on.slice(0, 4);
  const lines = ((p.detail as unknown as { lines?: DetailLine[] })?.lines ?? []) as DetailLine[];
  const name = (l: DetailLine) => (l.k === "job" || l.k === "pct" ? l.type || t("l_job") : t(`l_${l.k}`));
  const earn: PdfRow[] = (lines.length ? lines : [{ k: "hand", amount: gross } as DetailLine]).map((l) => ({
    cells: [name(l), l.qty != null ? (l.k === "reg" || l.k === "ot" ? `${l.qty} h` : String(l.qty)) : "", l.rate == null ? "" : l.k === "pct" ? `${l.rate}%` : l.k === "salary" ? t("perYear", { amt: money(l.rate) }) : money(l.rate), money(l.amount)] }));
  const off = r2(gross - sum(lines, (l) => l.amount));
  if (lines.length && Math.abs(off) > 0.005) earn.push({ cells: [t("otherPart"), "", "", off < 0 ? `-${money(-off)}` : money(off)] });
  const blocks: PdfBlock[] = [
    { type: "table", hideHeader: true, columns: [{ label: "", width: 1 }, { label: "", width: 1, align: "right" }], rows: [
      { cells: [{ text: p.person_name, sub: `${t(sub ? "sub" : "emp")}` }, L.address || ""], style: undefined },
      { cells: [t("paidOn", { d: L.date(p.paid_on) }), [p.payment_mode ? L.pay(p.payment_mode) : "", p.reference ?? ""].filter(Boolean).join(" · ")] }] },
    { type: "kpis", items: sub ? [{ label: t("paidKpi"), value: money(p.amount) }] : [{ label: t("gross"), value: money(gross) }, { label: t("withheld"), value: neg(r2(p.withheld + p.damages)) }, { label: t("net"), value: money(p.amount) }] },
    { type: "table", columns: [{ label: t("earned"), width: 3.4 }, { label: t("qty"), width: 1.2, align: "right" }, { label: t("rate"), width: 1.8, align: "right" }, { label: t("total"), width: 1.6, align: "right" }],
      rows: [...earn, { cells: [sub ? t("total") : t("gross"), "", "", money(gross)], style: "total" }] },
  ];
  if (!sub) {
    const key = (d: { code: string; name: string }) => (KNOWN.includes(dedCode(d)) ? dedCode(d) : d.name.trim().toLowerCase());
    const ytd = new Map<string, { name: string; rate: string; now: number; all: number }>();
    for (const x of upto) for (const d of x.deductions ?? []) { const k = key(d), c = ytd.get(k) ?? { name: d.name, rate: "", now: 0, all: 0 }; c.all = r2(c.all + Number(d.amount)); if (x.id === p.id) { c.now = r2(c.now + Number(d.amount)); c.name = d.name; c.rate = d.kind === "percent" ? `${d.rate}%` : ""; } ytd.set(k, c); }
    const dmg = sum(upto, (x) => x.damages), rows: PdfRow[] = Array.from(ytd.values()).map((d) => ({ cells: [d.name, d.rate, neg(d.now), neg(d.all)] }));
    if (dmg > 0) rows.push({ cells: [{ text: t("damages"), sub: (p.damage_lines ?? []).map((d) => d.name).join(", ") }, "", neg(p.damages), neg(dmg)] });
    blocks.push({ type: "table", columns: [{ label: t("withheld"), width: 3.4 }, { label: "", width: 1.2, align: "right" }, { label: t("thisPay"), width: 1.8, align: "right" }, { label: t("yearCol", { y: year }), width: 1.6, align: "right" }],
      rows: rows.length ? [...rows, { cells: [t("totalWithheld"), "", neg(r2(p.withheld + p.damages)), neg(r2(sum(upto, (x) => x.withheld) + dmg))], style: "total" }] : [{ cells: [t("noWithheld"), "", "-", "-"] }] });
    blocks.push({ type: "table", columns: [{ label: t("ytd", { y: year }), width: 3.4 }, { label: t("gross"), width: 1.5, align: "right" }, { label: t("withheld"), width: 1.5, align: "right" }, { label: t("net"), width: 1.6, align: "right" }],
      rows: [{ cells: [t("upto", { d: L.date(p.paid_on) }), money(sum(upto, grossPaid)), neg(r2(sum(upto, (x) => x.withheld) + dmg)), money(sum(upto, (x) => x.amount))] }] });
  } else blocks.push({ type: "note", text: `${t("ytd", { y: year })}: ${money(sum(upto, (x) => x.amount))}` });
  if (p.notes) blocks.push({ type: "note", text: p.notes });
  blocks.push({ type: "note", text: sub ? t("subNote") : t("disclaimer") });
  return { title: t("stub"), subtitle: t("period", { a: L.date(p.period_from), b: L.date(p.period_to) }), company: L.company, logo: L.logo, lang: L.lang, noBrand: L.noBrand, blocks, fileName: pdfFileName(t("stub"), p.person_name, p.paid_on) };
}

const shell = (title: string, subtitle: string, L: DocL, blocks: PdfBlock[], landscape: boolean): PdfDoc => ({ title, subtitle, company: L.company, logo: L.logo, lang: L.lang, noBrand: L.noBrand, landscape, fontSize: 9, blocks: [...blocks, { type: "note", text: L.t("disclaimer") }], fileName: pdfFileName(title, L.company, subtitle) });

// Resumen: una línea por nómina
export function summaryPdf(runs: PayRun[], range: string, L: DocL, span: (a: string, b: string) => string): PdfDoc {
  const { t, money } = L, neg = (v: number) => (v > 0 ? `-${money(v)}` : "-");
  const list = [...runs].sort((a, b) => a.paid_on.localeCompare(b.paid_on));
  const s = (f: (r: PayRun) => number) => sum(list, f);
  const cells = (r: { gross: number; withheld: number; damages: number; net: number; employer: number; subs: number; cost: number }) => [money(r.gross), neg(r2(r.withheld + r.damages)), money(r.net), money(r.employer), money(r.subs), money(r.cost)];
  const tot = { gross: s((r) => r.gross), withheld: s((r) => r.withheld), damages: s((r) => r.damages), net: s((r) => r.net), employer: s((r) => r.employer), subs: s((r) => r.subs), cost: s((r) => r.cost) };
  return shell(t("summary"), range, L, [
    { type: "kpis", items: [{ label: t("grossEmp"), value: money(tot.gross) }, { label: t("netEmp"), value: money(tot.net) }, { label: t("subs"), value: money(tot.subs) }, { label: t("cost"), value: money(tot.cost) }] },
    { type: "table", columns: [{ label: t("periodCol"), width: 2.3 }, { label: t("paidCol"), width: 1.3 }, { label: t("type"), width: 1.5 }, ...["gross", "withheld", "net", "employer", "subs", "costCol"].map((k) => ({ label: t(k), width: k === "subs" ? 1.9 : 1.5, align: "right" as const }))],
      rows: [...list.map((r): PdfRow => ({ cells: [span(r.from, r.to), L.date(r.paid_on), t(`k_${r.kind}`), ...cells(r)] })), { cells: [t("total"), "", "", ...cells(tot)], style: "total" }] },
    { type: "note", text: t("summaryNote") },
  ], true);
}

// Detalle por persona: cada descuento en su columna. Juntos por persona en las fechas escogidas
export function detailPdf(pays: SavedPay[], range: string, L: DocL): PdfDoc {
  const { t, money } = L, neg = (v: number) => (v > 0 ? `-${money(v)}` : "-");
  const emp = pays.filter((p) => !isSub(p)), cols = ["ss", "medicare", "federal", "state", "other"];
  const people = new Map<string, SavedPay[]>();
  emp.forEach((p) => people.set(p.user_id, [...(people.get(p.user_id) ?? []), p]));
  const ded = (l: SavedPay[], c: string) => r2(l.reduce((a, p) => a + (p.deductions ?? []).filter((d) => (KNOWN.includes(dedCode(d)) ? dedCode(d) : "other") === c).reduce((x, d) => x + Number(d.amount), 0), 0));
  const used = cols.filter((c) => ded(emp, c) > 0), anyDmg = emp.some((p) => p.damages > 0);
  const row = (name: string, l: SavedPay[], style?: "total"): PdfRow => ({ style, cells: [name, money(sum(l, grossPaid)), ...used.map((c) => neg(ded(l, c))), ...(anyDmg ? [neg(sum(l, (p) => p.damages))] : []), money(sum(l, (p) => p.amount)), money(sum(l, (p) => p.employer))] });
  return shell(t("detail"), range, L, [
    { type: "kpis", items: [{ label: t("gross"), value: money(sum(emp, grossPaid)) }, { label: t("withheld"), value: neg(r2(sum(emp, (p) => p.withheld) + sum(emp, (p) => p.damages))) }, { label: t("net"), value: money(sum(emp, (p) => p.amount)) }, { label: t("employer"), value: money(sum(emp, (p) => p.employer)) }] },
    { type: "table", columns: [{ label: t("person"), width: 2.4 }, { label: t("gross"), width: 1.5, align: "right" }, ...used.map((c) => ({ label: t(`c_${c}`), width: 1.4, align: "right" as const })), ...(anyDmg ? [{ label: t("damages"), width: 1.2, align: "right" as const }] : []), { label: t("net"), width: 1.5, align: "right" }, { label: t("employer"), width: 1.4, align: "right" }],
      rows: people.size ? [...Array.from(people.values()).sort((a, b) => a[0].person_name.localeCompare(b[0].person_name)).map((l) => row(l[l.length - 1].person_name, l)), row(t("total"), emp, "total")] : [{ cells: [t("nothing")], style: "section" }] },
  ], true);
}

export function subsPdf(pays: SavedPay[], business: Record<string, string>, range: string, L: DocL): PdfDoc {
  const { t, money } = L, subs = pays.filter(isSub), people = new Map<string, SavedPay[]>();
  subs.forEach((p) => people.set(p.user_id, [...(people.get(p.user_id) ?? []), p]));
  return { ...shell(t("subsReport"), range, L, [
    { type: "kpis", items: [{ label: t("paidKpi"), value: money(sum(subs, (p) => p.amount)) }, { label: t("people"), value: String(people.size) }] },
    { type: "table", columns: [{ label: t("person"), width: 2.6 }, { label: t("business"), width: 2.6 }, { label: t("payments"), width: 1, align: "right" }, { label: t("total"), width: 1.6, align: "right" }],
      rows: people.size ? [...Array.from(people.values()).sort((a, b) => a[0].person_name.localeCompare(b[0].person_name)).map((l): PdfRow => ({ cells: [l[l.length - 1].person_name, business[l[0].user_id] || "-", String(l.length), money(sum(l, (p) => p.amount))] })),
        { cells: [t("total"), "", String(subs.length), money(sum(subs, (p) => p.amount))], style: "total" }] : [{ cells: [t("nothing")], style: "section" }] },
  ], false) };
}

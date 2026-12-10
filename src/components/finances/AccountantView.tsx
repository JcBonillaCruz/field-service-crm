"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DatePicker from "@/components/ui/DatePicker";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useFinTx } from "@/i18n/useFinTx";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import PdfViewer from "@/components/ui/PdfViewer";
import type { PdfDoc, PdfRow } from "@/lib/report-pdf";
import { pdfFileName } from "@/lib/report-pdf";
import { vendorLabel } from "@/lib/vendor-key";
import { makeZip, safeName, type ZipFile } from "@/lib/zip-store";
import { makeXlsx, type XSheet } from "@/lib/xlsx-lite";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import type { AccData, AccExpense, AccIncome } from "@/lib/accountant-server";

// =====================================================================
// Paso 10.5 · Reporte para el contador (Finanzas y Trabajos lo abren igual).
// Periodo arriba; filtros por proveedor (Home Depot = THE HOME DEPOT #6512), categoría, forma de pago y "solo con recibo".
// Pestañas: Resumen · Gastos · Cobros · Por proveedor · Por categoría. Imprimir PDF y bajar CSV de lo que está filtrado.
// =====================================================================
type Tab = "summary" | "expenses" | "income" | "customers" | "vendors" | "categories";
type Period = { p: string; m: string; n: number; title: string; from: string; to: string; prevHref: string; nextHref: string; links: { p: string; href: string }[] };

export default function AccountantView({ data, period, company, preparedBy, base }: { data: AccData; period: Period; company: string; preparedBy: string; base: string }) {
  const t = useTranslations("acct");
  const router = useRouter();
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const fx = useFinTx();
  const [tab, setTab] = useState<Tab>("expenses"); // Paso 11.9e: abre en Gastos; el resumen va arriba
  const [vendor, setVendor] = useState("");
  const [cat, setCat] = useState("");
  const [mode, setMode] = useState("");
  const [receipt, setReceipt] = useState(false);
  const [cust, setCust] = useState(""); // Paso 11.9: filtrar por cliente
  const [q, setQ] = useState("");
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  const tmd = (iso: string) => new Date(iso).toLocaleString(fx.tag, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });
  // Paso 10.5b · hora impresa en el recibo ("14:14" → "2:14 p.m.") y hora en que se anotó
  const rt = (hm: string | null) => { if (!hm) return ""; const [h, m] = hm.split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(fx.tag, { hour: "numeric", minute: "2-digit" }); };
  const enteredTxt = (e: AccExpense) => `${t(e.scanned ? "scannedOn" : "entered")} ${tmd(e.at)}`;
  const [zip, setZip] = useState<{ n: number; total: number } | null>(null);
  // Paso 10.5j: color del reporte (PDF y Excel). Por defecto azul marino; se recuerda en este aparato.
  const [accent, setAccentRaw] = useState(() => { try { return localStorage.getItem("bp_acct_accent") || ACCENTS[0].hex; } catch { return ACCENTS[0].hex; } });
  const setAccent = (h: string) => { setAccentRaw(h); try { localStorage.setItem("bp_acct_accent", h); } catch { /* sin almacenamiento */ } };
  const usDate = (iso: string) => { const [y, mo, d] = iso.slice(0, 10).split("-"); return `${mo}/${d}/${y}`; };
  const shortAt = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }).replace(",", "");

  // Proveedores agrupados (mismo proveedor aunque se escriba distinto)
  const vendors = useMemo(() => {
    const m = new Map<string, { key: string; names: string[]; n: number; total: number; cats: Set<string> }>();
    data.expenses.forEach((e) => {
      const k = e.vkey || "—";
      const v = m.get(k) ?? { key: k, names: [], n: 0, total: 0, cats: new Set<string>() };
      v.names.push(e.vendor); v.n++; v.total += e.amount; v.cats.add(e.category); m.set(k, v);
    });
    return Array.from(m.values()).map((v) => ({ ...v, label: v.key === "—" ? t("noVendor") : vendorLabel(v.names) })).sort((a, b) => b.total - a.total);
  }, [data.expenses, t]);
  const vName = (k: string) => vendors.find((v) => v.key === k)?.label ?? k;

  const term = q.trim().toLowerCase();
  const ex = useMemo(() => data.expenses.filter((e) => (!vendor || (e.vkey || "—") === vendor) && (!cat || e.category === cat) && (!mode || e.mode === mode) && (!receipt || e.receipt) && (!cust || e.cid === cust)
    && (!term || `${e.vendor} ${e.category} ${e.notes ?? ""} ${e.job ?? ""} ${e.customer ?? ""} ${e.ref ?? ""}`.toLowerCase().includes(term))), [data.expenses, vendor, cat, mode, receipt, term, cust]);
  const inc = useMemo(() => (vendor || cat || receipt ? [] : data.income.filter((i) => (!mode || i.mode === mode) && (!cust || i.cid === cust)
    && (!term || `${i.who} ${i.what} ${i.ref ?? ""}`.toLowerCase().includes(term)))), [data.income, vendor, cat, mode, receipt, term, cust]);
  const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
  const totalEx = sum(ex), totalIn = sum(inc), taxEx = ex.reduce((a, e) => a + e.tax, 0);
  const filtered = Boolean(vendor || cat || mode || receipt || term || cust);
  // Paso 11.9 · Por cliente: cuánto pagó, cuánto se gastó con él y la ganancia (todos los módulos)
  const custNames = useMemo(() => {
    const m = new Map<string, string>();
    data.expenses.forEach((e) => { if (e.cid && e.customer) m.set(e.cid, e.customer); });
    data.income.forEach((i) => { if (i.cid && i.who) m.set(i.cid, i.who); });
    return m;
  }, [data]);
  const custRows = useMemo(() => {
    const m = new Map<string, { k: string; name: string; inc: number; ex: number; nIn: number; nEx: number }>();
    const row = (cid: string | null) => { const k = cid ?? "—"; const v = m.get(k) ?? { k, name: cid ? custNames.get(cid) || "—" : t("noCustomer"), inc: 0, ex: 0, nIn: 0, nEx: 0 }; m.set(k, v); return v; };
    inc.forEach((i) => { const v = row(i.cid); v.inc += i.amount; v.nIn++; });
    ex.forEach((e) => { const v = row(e.cid); v.ex += e.amount; v.nEx++; });
    return Array.from(m.values()).map((v) => ({ ...v, profit: v.inc - v.ex, margin: v.inc > 0 ? Math.round(((v.inc - v.ex) / v.inc) * 100) : null }))
      .sort((a, b) => (a.k === "—" ? 1 : b.k === "—" ? -1 : b.inc - a.inc || b.ex - a.ex));
  }, [inc, ex, custNames, t]);
  const byCat = useMemo(() => {
    const m = new Map<string, { n: number; total: number }>();
    ex.forEach((e) => { const v = m.get(e.category) ?? { n: 0, total: 0 }; v.n++; v.total += e.amount; m.set(e.category, v); });
    return Array.from(m.entries()).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.total - a.total);
  }, [ex]);
  const vendorRows = useMemo(() => {
    const m = new Map<string, { n: number; total: number; receipts: number }>();
    ex.forEach((e) => { const k = e.vkey || "—"; const v = m.get(k) ?? { n: 0, total: 0, receipts: 0 }; v.n++; v.total += e.amount; if (e.receipt) v.receipts++; m.set(k, v); });
    return Array.from(m.entries()).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.total - a.total);
  }, [ex]);
  const cats = useMemo(() => Array.from(new Set(data.expenses.map((e) => e.category))).sort(), [data.expenses]);
  const modes = useMemo(() => Array.from(new Set([...data.expenses.map((e) => e.mode), ...data.income.map((i) => i.mode)].filter(Boolean) as string[])).sort(), [data]);

  async function openReceipt(path: string) {
    const { data: d } = await createClient().storage.from("sales-attachments").createSignedUrl(path, 300);
    if (d?.signedUrl) window.open(d.signedUrl, "_blank", "noopener");
  }

  const filterText = [vendor && `${t("vendor")}: ${vName(vendor)}`, cat && `${t("category")}: ${fx.cat(cat)}`, mode && `${t("payMode")}: ${fx.pay(mode)}`, receipt && t("onlyReceipt"), cust && `${t("customer")}: ${custNames.get(cust) ?? ""}`, term && `"${q.trim()}"`].filter(Boolean).join(" · ");

  // Paso 10.5j: PDF horizontal, letra de 9 pt, todas las columnas que pide el contador, sin cuadros y sin verde
  function printPdf() {
    const EXP = "#9f1239", INC = "#1e3a8a"; // rayita de Gastos (vino) y de Cobros (azul): se distinguen de un vistazo
    const exRows: PdfRow[] = ex.map((e) => ({ cells: [usDate(e.date), rt(e.rtime) || "—", shortAt(e.at), e.vendor || "—", fx.cat(e.category), [e.job, e.customer].filter(Boolean).join(" · ") || "—",
      e.mode ? fx.pay(e.mode) : "—", e.card ? `x${e.card}` : "", e.ref ?? "", e.receipt ? t("yes") : "—", e.tax ? fx.money(e.tax) : "", fx.money(e.amount)] }));
    exRows.push({ style: "total", cells: [t("total"), "", "", "", "", "", "", "", "", "", fx.money(taxEx), fx.money(totalEx)] });
    const inRows: PdfRow[] = inc.map((i) => ({ cells: [usDate(i.date), shortAt(i.at), i.who || "—", i.kind === "payment" ? (i.what ? `${t("invoice")} ${i.what}` : t("invoice")) : fx.cat(i.what), i.mode ? fx.pay(i.mode) : "—", i.ref ?? "", fx.money(i.amount)] }));
    inRows.push({ style: "total", cells: [t("total"), "", "", "", "", "", fx.money(totalIn)] });
    const net = totalIn - totalEx;
    const doc: PdfDoc = {
      title: t("title"), subtitle: `${period.title}${filterText ? ` · ${filterText}` : ""}`, company, fileName: pdfFileName(company, "contador", period.from, period.to),
      footer: t("pdfFooter", { who: preparedBy }), lang: fx.locale === "es" ? "es" : "en", landscape: true, fontSize: 9, accent,
      blocks: [
        { type: "kpis", items: [
          ...(filtered && !inc.length ? [] : [{ label: t("kIn"), value: fx.money(totalIn) }]),
          { label: t("kOut"), value: fx.money(totalEx) },
          ...(filtered && !inc.length ? [] : [{ label: t("kNet"), value: fx.money(net), tone: (net < 0 ? "neg" : "pos") as "neg" | "pos" }]),
          { label: t("kTax"), value: fx.money(taxEx) },
          { label: t("kReceipts"), value: `${ex.filter((e) => e.receipt).length} / ${ex.length}` },
        ] },
        { type: "heading", text: t("byCategory") },
        { type: "table", columns: [{ label: t("category"), width: 6 }, { label: t("count"), width: 1.4, align: "right" }, { label: t("tax"), width: 1.6, align: "right" }, { label: t("amount"), width: 2, align: "right" }, { label: "%", width: 1, align: "right" }],
          rows: byCat.map((c) => ({ cells: [fx.cat(c.k), String(c.n), fx.money(ex.filter((e) => e.category === c.k).reduce((a, e) => a + e.tax, 0)), fx.money(c.total), totalEx ? `${Math.round((c.total / totalEx) * 100)}%` : ""] })) },
        { type: "heading", text: t("byVendor") },
        { type: "table", columns: [{ label: t("vendor"), width: 6 }, { label: t("count"), width: 1.4, align: "right" }, { label: t("receipts"), width: 1.6, align: "right" }, { label: t("amount"), width: 2, align: "right" }, { label: "%", width: 1, align: "right" }],
          rows: vendorRows.map((v) => ({ cells: [vName(v.k), String(v.n), String(v.receipts), fx.money(v.total), totalEx ? `${Math.round((v.total / totalEx) * 100)}%` : ""] })) },
        ...(custRows.length ? [
          { type: "heading" as const, text: t("byCustomer") },
          { type: "table" as const, columns: [{ label: t("customer"), width: 6 }, { label: t("colCollected"), width: 2, align: "right" as const }, { label: t("colCosts"), width: 2, align: "right" as const }, { label: t("colProfit"), width: 2, align: "right" as const }, { label: "%", width: 1, align: "right" as const }],
            rows: custRows.map((c) => ({ cells: [c.name, fx.money(c.inc), fx.money(c.ex), fx.money(c.profit), c.margin === null ? "" : `${c.margin}%`] })) },
        ] : []),
        { type: "heading", text: t("expensesH", { n: ex.length }), mark: EXP },
        // anchos en puntos aproximados (hoja horizontal de 736 pt): que quepa todo en una línea a 9 pt
        { type: "table", columns: [{ label: t("date"), width: 56 }, { label: t("receiptTimeS"), width: 44 }, { label: t("entered"), width: 66 }, { label: t("merchant"), width: 82 },
          { label: t("category"), width: 92 }, { label: t("job"), width: 96 }, { label: t("payS"), width: 66 }, { label: t("cardS"), width: 38 }, { label: t("receiptNoS"), width: 60 },
          { label: t("receiptS"), width: 32 }, { label: t("taxS"), width: 42, align: "right" }, { label: t("amount"), width: 50, align: "right" }], rows: exRows },
        ...(inc.length ? [
          { type: "heading" as const, text: t("incomeH", { n: inc.length }), mark: INC },
          { type: "table" as const, columns: [{ label: t("date"), width: 56 }, { label: t("entered"), width: 66 }, { label: t("customer"), width: 150 }, { label: t("concept"), width: 140 },
            { label: t("payMethod"), width: 100 }, { label: t("ref"), width: 160 }, { label: t("amount"), width: 64, align: "right" as const }], rows: inRows },
        ] : []),
        { type: "note", text: t("pdfNote") },
        ...(data.capped ? [{ type: "note" as const, text: t("capped") }] : []),
      ],
    };
    setPdf(doc);
  }

  // Paso 10.5j: Excel de verdad (.xlsx) con varias hojas, listo para el contador
  function excel() {
    const sub = `${company} · ${period.title}${filterText ? ` · ${filterText}` : ""}`;
    const sheets: XSheet[] = [
      { name: t("tab.summary"), title: t("title"), subtitle: sub, cols: [{ label: t("concept"), width: 34 }, { label: t("amount"), width: 16, kind: "money" }],
        rows: [[t("kIn"), totalIn], [t("kOut"), totalEx], [t("kNet"), totalIn - totalEx], [t("kTax"), taxEx], [t("kReceipts"), `${ex.filter((e) => e.receipt).length} / ${ex.length}`]] },
      { name: t("tab.expenses"), title: t("expensesH", { n: ex.length }), subtitle: sub,
        cols: [{ label: t("date"), width: 11, kind: "date" }, { label: t("receiptTime"), width: 10 }, { label: t("enteredAt"), width: 17 }, { label: t("merchant"), width: 26 },
          { label: t("category"), width: 22 }, { label: t("job"), width: 28 }, { label: t("payMethod"), width: 15 }, { label: t("card"), width: 8 }, { label: t("receiptNo"), width: 15 },
          { label: t("receipt"), width: 8 }, { label: t("tax"), width: 11, kind: "money" }, { label: t("amount"), width: 12, kind: "money" }, { label: t("notes"), width: 36 }],
        rows: ex.map((e) => [e.date, rt(e.rtime), shortAt(e.at), e.vendor, fx.cat(e.category), [e.job, e.customer].filter(Boolean).join(" · "), e.mode ? fx.pay(e.mode) : "",
          e.card ? `x${e.card}` : "", e.ref ?? "", e.receipt ? t("yes") : "", e.tax || null, e.amount, e.notes ?? ""]),
        total: [t("total"), "", "", "", "", "", "", "", "", "", taxEx, totalEx, ""] },
      { name: t("tab.income"), title: t("incomeH", { n: inc.length }), subtitle: sub,
        cols: [{ label: t("date"), width: 11, kind: "date" }, { label: t("enteredAt"), width: 17 }, { label: t("customer"), width: 28 }, { label: t("concept"), width: 26 },
          { label: t("payMethod"), width: 16 }, { label: t("ref"), width: 22 }, { label: t("amount"), width: 13, kind: "money" }],
        rows: inc.map((i) => [i.date, shortAt(i.at), i.who, i.kind === "payment" ? `${t("invoice")} ${i.what}` : fx.cat(i.what), i.mode ? fx.pay(i.mode) : "", i.ref ?? "", i.amount]),
        total: [t("total"), "", "", "", "", "", totalIn] },
      { name: t("tab.categories"), title: t("byCategory"), subtitle: sub,
        cols: [{ label: t("category"), width: 30 }, { label: t("count"), width: 10, kind: "number" }, { label: t("tax"), width: 13, kind: "money" }, { label: t("amount"), width: 14, kind: "money" }],
        rows: byCat.map((c) => [fx.cat(c.k), c.n, ex.filter((e) => e.category === c.k).reduce((a, e) => a + e.tax, 0), c.total]), total: [t("total"), ex.length, taxEx, totalEx] },
      { name: t("tab.vendors"), title: t("byVendor"), subtitle: sub,
        cols: [{ label: t("vendor"), width: 30 }, { label: t("count"), width: 10, kind: "number" }, { label: t("receipts"), width: 10, kind: "number" }, { label: t("amount"), width: 14, kind: "money" }],
        rows: vendorRows.map((v) => [vName(v.k), v.n, v.receipts, v.total]), total: [t("total"), ex.length, ex.filter((e) => e.receipt).length, totalEx] },
      { name: t("tab.customers"), title: t("byCustomer"), subtitle: sub,
        cols: [{ label: t("customer"), width: 30 }, { label: t("colCollected"), width: 14, kind: "money" }, { label: t("colCosts"), width: 14, kind: "money" }, { label: t("colProfit"), width: 14, kind: "money" }],
        rows: custRows.map((c) => [c.name, c.inc, c.ex, c.profit]), total: [t("total"), totalIn, totalEx, totalIn - totalEx] },
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(makeXlsx(sheets, accent));
    a.download = pdfFileName(company, "contador", period.from, period.to).replace(/\.pdf$/, ".xlsx");
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }

  // Paso 10.5b · Todos los recibos de lo filtrado en un ZIP (+ una lista en CSV para el contador)
  async function downloadZip() {
    const withR = ex.filter((e) => e.receipt);
    if (!withR.length || zip) return;
    setZip({ n: 0, total: withR.length });
    const sb = createClient().storage.from("sales-attachments");
    const { data: urls } = await sb.createSignedUrls(withR.map((e) => e.receipt!), 600);
    const files: ZipFile[] = [];
    const used = new Set<string>();
    const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const list = [[t("file"), t("date"), t("receiptTime"), t("enteredAt"), t("vendor"), t("category"), t("job"), t("paidWith"), t("tax"), t("amount")].map(esc).join(",")];
    for (let i = 0; i < withR.length; i++) {
      const e = withR[i];
      setZip({ n: i + 1, total: withR.length });
      const url = urls?.[i]?.signedUrl;
      if (!url) continue;
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = new Uint8Array(await res.arrayBuffer());
        const ext = (e.rname?.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? e.receipt!.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? "jpg").toLowerCase();
        let name = `${e.date}${e.rtime ? `_${e.rtime.replace(":", "")}` : ""}_${safeName(e.vendor || t("noVendor"))}_${e.amount.toFixed(2)}`;
        let k = 2; while (used.has(name)) name = `${name.replace(/_\d+$/, "")}_${k++}`;
        used.add(name);
        files.push({ name: `${name}.${ext}`, data, date: new Date(e.at) });
        list.push([`${name}.${ext}`, e.date, rt(e.rtime), tmd(e.at), e.vendor, fx.cat(e.category), [e.job, e.customer].filter(Boolean).join(" · "), e.mode ? fx.pay(e.mode) : "", e.tax.toFixed(2), e.amount.toFixed(2)].map(esc).join(","));
      } catch { /* se salta el que no baje */ }
    }
    files.push({ name: `${t("zipList")}.csv`, data: new TextEncoder().encode("\ufeff" + list.join("\n")) });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(makeZip(files));
    a.download = pdfFileName(company, "recibos", period.from, period.to).replace(/\.pdf$/, ".zip");
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setZip(null);
  }
  const nReceipts = ex.filter((e) => e.receipt).length;

  const card = "rounded-2xl border border-[#e6e9ed] bg-white";
  const tabs: Tab[] = ["expenses", "income", "customers", "vendors", "categories"];
  const ExpTable = ({ rows }: { rows: AccExpense[] }) => rows.length === 0 ? <p className="px-5 py-10 text-center text-[14px] text-slate-500">{t("noExpenses")}</p> : (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
          <thead><tr className="bg-[#fafbfc] text-left text-[11.5px] font-bold uppercase tracking-[0.05em] text-slate-500">
            <th className="px-4 py-2.5">{t("dateTime")}</th><th className="px-4 py-2.5">{t("vendor")}</th><th className="px-4 py-2.5">{t("categoryJob")}</th><th className="px-4 py-2.5">{t("paidWith")}</th><th className="px-4 py-2.5 text-right">{t("tax")}</th><th className="px-4 py-2.5 text-right">{t("amount")}</th><th className="px-4 py-2.5 text-right">{t("receipt")}</th>
          </tr></thead>
          <tbody>{rows.map((e) => (
            <tr key={e.id} className="border-t border-[#f1f3f5]">
              <td className="whitespace-nowrap px-4 py-2.5">{fx.fmtD(e.date)}{e.rtime && <span className="font-semibold"> · {rt(e.rtime)}</span>}<span className="block text-[12px] text-slate-500">{enteredTxt(e)}</span></td>
              <td className="px-4 py-2.5"><button type="button" onClick={() => setVendor(e.vkey || "—")} className="text-left font-semibold hover:text-[#0f766e] hover:underline">{e.vendor || "—"}</button></td>
              <td className="px-4 py-2.5">{fx.cat(e.category)}{(e.job || e.customer) && <span className="block text-[12px] text-slate-500">{[e.job, e.customer].filter(Boolean).join(" · ")}</span>}</td>
              <td className="whitespace-nowrap px-4 py-2.5">{e.mode ? fx.pay(e.mode) : "—"}{e.card && <span className="block text-[12px] text-slate-500">•••• {e.card}</span>}</td>
              <td className="px-4 py-2.5 text-right text-slate-500">{e.tax ? fx.money(e.tax) : ""}</td>
              <td className="px-4 py-2.5 text-right font-bold text-[#be123c]">{fx.money(e.amount)}</td>
              <td className="px-4 py-2.5 text-right">{e.receipt ? <button type="button" onClick={() => openReceipt(e.receipt!)} className="whitespace-nowrap rounded-lg border border-[#dfe4e8] px-2.5 py-1 text-[12.5px] font-bold text-[#0f766e] hover:border-[#14a39a]">{t("see")}</button> : <span className="text-slate-400">—</span>}</td>
            </tr>))}</tbody>
        </table>
      </div>
      <ul className="divide-y divide-[#f1f3f5] md:hidden">{rows.map((e) => (
        <li key={e.id} className="flex items-start gap-3 px-4 py-3">
          <span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{e.vendor || "—"}</b>
            <span className="block text-[12px] text-slate-500">{fx.fmtD(e.date)}{e.rtime ? ` · ${rt(e.rtime)}` : ""} · {fx.cat(e.category)}</span>
            <span className="block text-[11.5px] text-slate-400">{enteredTxt(e)}</span>
            {(e.job || e.customer) && <span className="block truncate text-[12px] text-slate-500">{[e.job, e.customer].filter(Boolean).join(" · ")}</span>}</span>
          <span className="text-right"><b className="block text-[14px] text-[#be123c]">{fx.money(e.amount)}</b>{e.receipt && <button type="button" onClick={() => openReceipt(e.receipt!)} className="text-[12.5px] font-bold text-[#0f766e]">{t("receipt")}</button>}</span>
        </li>))}</ul>
      <div className="flex justify-between border-t border-[#e6e9ed] px-4 py-3 text-[14px]"><b>{t("countExpenses", { n: rows.length, r: rows.filter((e) => e.receipt).length })}</b><b>{fx.money(sum(rows))}</b></div>
    </>
  );
  const IncTable = ({ rows }: { rows: AccIncome[] }) => rows.length === 0 ? <p className="px-5 py-10 text-center text-[14px] text-slate-500">{filtered && (vendor || cat || receipt) ? t("incomeHidden") : t("noIncome")}</p> : (
    <>
      <ul className="divide-y divide-[#f1f3f5]">{rows.map((i) => (
        <li key={i.id} className="flex items-center gap-3 px-4 py-3 text-[13.5px]">
          <span className="w-[92px] shrink-0 text-slate-500">{fx.fmtD(i.date)}</span>
          <span className="min-w-0 flex-1"><b className="block truncate">{i.who || "—"}</b><span className="text-[12px] text-slate-500">{i.kind === "payment" ? `${t("invoice")} ${i.what}` : fx.cat(i.what)}{i.mode ? ` · ${fx.pay(i.mode)}` : ""}{i.ref ? ` · ${i.ref}` : ""}</span></span>
          {i.doc ? <Link prefetch={false} href={`/dashboard/invoices/${i.doc}`} className="font-bold text-[#0b1f3a] hover:underline">{fx.money(i.amount)}</Link> : <b className="text-[#0b1f3a]">{fx.money(i.amount)}</b>}
        </li>))}</ul>
      <div className="flex justify-between border-t border-[#e6e9ed] px-4 py-3 text-[14px]"><b>{t("countIncome", { n: rows.length })}</b><b className="text-[#0b1f3a]">{fx.money(sum(rows))}</b></div>
    </>
  );

  return (
    <div className="space-y-4 px-4 py-5 sm:px-6 lg:px-7 lg:py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-[21px] font-extrabold text-[#0b1f3a]">{t("title")}</h1><p className="mt-1 max-w-[62ch] text-[14px] text-slate-500">{t("sub")}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={downloadZip} disabled={!nReceipts || Boolean(zip)} title={nReceipts ? undefined : t("zipNone")} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#dfe4e8] bg-white px-4 py-2.5 text-[14px] font-bold text-[#0b1f3a] hover:border-[#14a39a] disabled:opacity-50">
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
            {zip ? t("zipBusy", { n: zip.n, total: zip.total }) : t("zip", { n: nReceipts })}
          </button>
          <button type="button" onClick={excel} className="whitespace-nowrap rounded-xl border border-[#dfe4e8] bg-white px-4 py-2.5 text-[14px] font-bold text-[#0b1f3a] hover:border-[#14a39a]">{t("excel")}</button>
          <button type="button" onClick={printPdf} className="whitespace-nowrap rounded-xl bg-[#0f766e] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#0c5f59]">{t("viewPdf")}</button>
        </div>
      </div>

      <section className={`${card} flex flex-wrap items-center gap-2.5 p-3.5`}>
        {/* Paso 10.5j: el mes que quieras (calendario) y cuántos meses: 1 · 3 · 6 · 12, o fechas libres */}
        <div className="flex w-full flex-wrap items-center gap-2.5">
          {period.p !== "custom" && (
            <div className="flex items-center rounded-[10px] border border-[#dfe4e8]">
              <Link prefetch={false} href={period.prevHref} aria-label={t("prev")} className="px-2.5 py-2 text-[16px] text-slate-500 hover:text-[#0b1f3a]">‹</Link>
              <MonthPicker value={period.m} title={period.title} base={base} n={period.n} />
              <Link prefetch={false} href={period.nextHref} aria-label={t("next")} className="px-2.5 py-2 text-[16px] text-slate-500 hover:text-[#0b1f3a]">›</Link>
            </div>
          )}
          <div className="flex gap-[3px] overflow-x-auto rounded-[10px] bg-[#f1f3f5] p-[3px] text-[13px] font-bold [scrollbar-width:none]">
            {period.links.map((l) => <Link key={l.p} prefetch={false} href={l.href} className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${period.p === l.p ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500"}`}>{l.p === "custom" ? t("per.custom") : t("months", { n: Number(l.p) })}</Link>)}
          </div>
          {period.p === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-[150px]"><DatePicker value={from} onChange={setFrom} /></div><span className="text-slate-400">–</span>
              <div className="w-[150px]"><DatePicker value={to} onChange={setTo} /></div>
              <button type="button" onClick={() => router.push(`${base}?p=custom&from=${from}&to=${to}`)} className="whitespace-nowrap rounded-[10px] bg-[#0b1f3a] px-3 py-2 text-[13px] font-bold text-white">{t("apply")}</button>
            </div>
          )}
          <div className="ml-auto flex items-center gap-1.5" role="radiogroup" aria-label={t("color")}>
            <span className="mr-0.5 text-[12px] font-semibold text-slate-500">{t("color")}</span>
            {ACCENTS.map((c) => (
              <button key={c.hex} type="button" role="radio" aria-checked={accent === c.hex} aria-label={t(`colors.${c.k}`)} title={t(`colors.${c.k}`)} onClick={() => setAccent(c.hex)}
                className={`h-6 w-6 rounded-full ring-offset-2 transition ${accent === c.hex ? "ring-2 ring-[#0b1f3a]" : "hover:scale-110"}`} style={{ background: c.hex }} />
            ))}
          </div>
        </div>
        <div className="min-w-[190px] flex-1 sm:max-w-[240px]"><SearchSelect value={vendor} onChange={setVendor} ariaLabel={t("vendor")} placeholder={t("allVendors")}
          options={[{ value: "", label: t("allVendors") }, ...vendors.map((v) => ({ value: v.key, label: v.label, hint: String(v.n), search: v.names.join(" ") }))]} /></div>
        <div className="min-w-[190px] flex-1 sm:max-w-[240px]"><SearchSelect value={cust} onChange={setCust} ariaLabel={t("customer")} placeholder={t("allCustomers")}
          options={[{ value: "", label: t("allCustomers") }, ...Array.from(custNames.entries()).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => ({ value: k, label: n }))]} /></div>
        <div className="min-w-[170px] sm:w-[200px]"><SelectMenu value={cat} onChange={setCat} ariaLabel={t("category")} options={[{ value: "", label: t("allCategories") }, ...cats.map((c) => ({ value: c, label: fx.cat(c) }))]} /></div>
        <div className="min-w-[150px] sm:w-[170px]"><SelectMenu value={mode} onChange={setMode} ariaLabel={t("payMode")} options={[{ value: "", label: t("allModes") }, ...modes.map((m) => ({ value: m, label: fx.pay(m) }))]} /></div>
        <button type="button" onClick={() => setReceipt(!receipt)} aria-pressed={receipt} className={`whitespace-nowrap rounded-[10px] border px-3 py-2 text-[13px] font-bold ${receipt ? "border-[#14a39a] bg-[#f3fbf8] text-[#0f766e]" : "border-[#dfe4e8] text-slate-600"}`}>{t("onlyReceipt")}</button>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-10 min-w-[150px] flex-1 rounded-[10px] border border-[#dfe4e8] px-3 text-[14px] outline-none focus:border-[#0f766e]" />
        {filtered && <button type="button" onClick={() => { setVendor(""); setCat(""); setMode(""); setReceipt(false); setQ(""); setCust(""); }} className="whitespace-nowrap text-[13px] font-bold text-red-600">{t("clear")}</button>}
      </section>

      {/* Paso 11.9e · Resumen arriba: a la izquierda categorías y proveedores (con gráficas), a la derecha los 4 totales en columna */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px]">
        <section className={`${card} p-4 lg:p-5`}>
          <div className="flex items-center justify-between"><h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">{t("byCategory")}</h2><button type="button" onClick={() => setTab("categories")} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">{t("seeAll")}</button></div>
          {byCat.length === 0 ? <p className="py-8 text-center text-[14px] text-slate-500">{t("noExpenses")}</p> : (
            <div className="mt-3 flex items-center gap-4">
              <CatDonut rows={byCat.slice(0, 6).map((c) => c.total)} total={totalEx} n={byCat.length} label={t("categoriesN", { n: byCat.length })} />
              <ul className="min-w-0 flex-1 space-y-1.5 text-[13px]">
                {byCat.slice(0, 6).map((c, i) => (
                  <li key={c.k}><button type="button" onClick={() => { setCat(c.k); setTab("expenses"); }} className="flex w-full items-center gap-2 text-left hover:text-[#0f766e]">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: DONUT[i % DONUT.length] }} />
                    <span className="min-w-0 flex-1 truncate text-slate-600">{fx.cat(c.k)}</span>
                    <span className="shrink-0 text-slate-400">{totalEx ? Math.round((c.total / totalEx) * 100) : 0}%</span>
                    <b className="shrink-0 tabular-nums text-[#be123c]">{fx.money(c.total)}</b></button></li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <section className={`${card} p-4 lg:p-5`}>
          <div className="flex items-center justify-between"><h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">{t("byVendor")}</h2><button type="button" onClick={() => setTab("vendors")} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">{t("seeAll")}</button></div>
          {vendorRows.length === 0 ? <p className="py-8 text-center text-[14px] text-slate-500">{t("noExpenses")}</p> : (
            <ul className="mt-3 space-y-2.5">
              {vendorRows.slice(0, 6).map((v) => (
                <li key={v.k}><button type="button" onClick={() => { setVendor(v.k); setTab("expenses"); }} className="block w-full text-left">
                  <span className="flex items-center justify-between gap-2 text-[13px]"><span className="min-w-0 truncate font-semibold text-[#0b1f3a]">{vName(v.k)}</span><b className="shrink-0 tabular-nums text-[#be123c]">{fx.money(v.total)}</b></span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-[#e11d48]/70" style={{ width: `${Math.max(3, (v.total / (vendorRows[0]?.total || 1)) * 100)}%` }} /></span>
                  <span className="mt-0.5 block text-[11.5px] text-slate-500">{t("nExp", { n: v.n, r: v.receipts })}</span>
                </button></li>
              ))}
            </ul>
          )}
        </section>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
          {[[t("kIn"), fx.money(totalIn), t("nPays", { n: inc.length }), "text-[#0b1f3a]", "income"], [t("kOut"), fx.money(totalEx), t("nExp", { n: ex.length, r: ex.filter((e) => e.receipt).length }), "text-[#be123c]", "expenses"],
            [t("kNet"), fx.money(totalIn - totalEx), totalIn > 0 ? t("margin", { n: Math.round(((totalIn - totalEx) / totalIn) * 100) }) : "—", (totalIn - totalEx < 0 ? "text-[#be123c]" : "text-[#047857]"), "customers"], [t("kTax"), fx.money(taxEx), t("taxHint"), "text-[#0b1f3a]", "expenses"]].map(([l, v, h, c, go]) => (
            <button type="button" key={l} onClick={() => setTab(go as Tab)} className={`${card} px-4 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_10px_24px_rgba(15,40,60,0.07)]`}>
              <p className="text-[12.5px] font-semibold text-slate-500">{l}</p><p className={`mt-0.5 text-[19px] font-extrabold tabular-nums ${c}`}>{v}</p><p className="mt-0.5 truncate text-[12px] text-slate-500">{h}</p>
            </button>
          ))}
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-[#e6e9ed] [scrollbar-width:none]" aria-label={t("title")}>
        {tabs.map((k) => <button key={k} type="button" onClick={() => setTab(k)} className={`whitespace-nowrap border-b-[3px] px-3.5 py-2.5 text-[14px] ${tab === k ? "border-[#0f766e] font-extrabold text-[#0f766e]" : "border-transparent font-semibold text-slate-500"}`}>{t(`tab.${k}`)}</button>)}
      </nav>

      {tab === "expenses" && <section className={`${card} overflow-hidden`}><ExpTable rows={ex} /></section>}
      {tab === "income" && <section className={`${card} overflow-hidden`}><IncTable rows={inc} /></section>}
      {tab === "customers" && (
        <section className={`${card} overflow-hidden`}>
          {custRows.length === 0 ? <p className="px-4 py-10 text-center text-[14px] text-slate-500">{t("noIncome")}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[13.5px]">
                <thead><tr className="bg-[#f8fafb] text-left text-[11.5px] font-bold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5">{t("customer")}</th><th className="px-4 py-2.5 text-right">{t("colCollected")}</th><th className="px-4 py-2.5 text-right">{t("colCosts")}</th><th className="px-4 py-2.5 text-right">{t("colProfit")}</th>
                </tr></thead>
                <tbody>
                  {custRows.map((c) => (
                    <tr key={c.k} onClick={() => { if (c.k !== "—") { setCust(c.k); setTab("income"); } }} className={`border-t border-[#f1f3f5] ${c.k === "—" ? "text-slate-500" : "cursor-pointer hover:bg-[#f7faf9]"}`}>
                      <td className="px-4 py-2.5"><b className={c.k === "—" ? "font-semibold italic" : ""}>{c.name}</b><span className="block text-[12px] text-slate-500">{t("custCounts", { i: c.nIn, e: c.nEx })}</span></td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[#0b1f3a]">{fx.money(c.inc)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[#be123c]">{c.ex ? `-${fx.money(c.ex)}` : fx.money(0)}</td>
                      <td className="px-4 py-2.5 text-right"><b className={`tabular-nums ${c.profit >= 0 ? "text-[#047857]" : "text-[#be123c]"}`}>{fx.money(c.profit)}</b>{c.margin !== null && <span className="ml-1.5 text-[11.5px] font-bold text-slate-500">{c.margin}%</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-[#f1f3f5] px-4 py-2.5 text-[12px] text-slate-500">{t("custHint")}</p>
        </section>
      )}
      {tab === "vendors" && (
        <section className={`${card} overflow-hidden`}>
          {vendorRows.length === 0 ? <p className="px-4 py-10 text-center text-[14px] text-slate-500">{t("noExpenses")}</p> : vendorRows.map((v) => (
            <button type="button" key={v.k} onClick={() => { setVendor(v.k); setTab("expenses"); }} className="flex w-full items-center gap-3 border-b border-[#f1f3f5] px-4 py-3 text-left text-[14px] hover:bg-[#f7faf9]">
              <span className="min-w-0 flex-1"><b>{vName(v.k)}</b><span className="block text-[12px] text-slate-500">{t("nExp", { n: v.n, r: v.receipts })}</span></span><b>{fx.money(v.total)}</b>
            </button>))}
        </section>
      )}
      {tab === "categories" && (
        <section className={`${card} overflow-hidden`}>
          {byCat.length === 0 ? <p className="px-4 py-10 text-center text-[14px] text-slate-500">{t("noExpenses")}</p> : byCat.map((c) => (
            <button type="button" key={c.k} onClick={() => { setCat(c.k); setTab("expenses"); }} className="flex w-full items-center gap-3 border-b border-[#f1f3f5] px-4 py-3 text-left text-[14px] hover:bg-[#f7faf9]">
              <span className="min-w-0 flex-1"><b>{fx.cat(c.k)}</b><span className="block text-[12px] text-slate-500">{c.n} · {totalEx ? Math.round((c.total / totalEx) * 100) : 0}%</span></span><b>{fx.money(c.total)}</b>
            </button>))}
        </section>
      )}
      {data.capped && <p className="text-[12.5px] text-amber-700">{t("capped")}</p>}
      {pdf && <PdfViewer doc={pdf} onClose={() => setPdf(null)} />}
    </div>
  );
}

// Paso 10.5j · Colores del reporte (PDF y Excel). Sin verde; el color solo se nota en títulos y encabezados.
const ACCENTS = [{ k: "navy", hex: "#0b1f3a" }, { k: "black", hex: "#111827" }, { k: "blue", hex: "#1e3a8a" }, { k: "wine", hex: "#7f1d1d" }, { k: "slate", hex: "#475569" }];

// Calendario de meses: se elige cualquier mes; el periodo termina en ese mes (1, 3, 6 o 12 meses)
function MonthPicker({ value, title, base, n }: { value: string; title: string; base: string; n: number }) {
  const t = useTranslations("acct");
  const router = useRouter();
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, i, 15)).toLocaleDateString(undefined, { month: "short", timeZone: "UTC" }).replace(".", ""));
  return (
    <Popover className="relative">
      <PopoverButton className="flex items-center gap-1.5 whitespace-nowrap px-1.5 py-2 text-[13.5px] font-bold text-[#0b1f3a] focus:outline-none" aria-label={t("pickMonth")}>
        <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><rect x="3" y="4.5" width="14" height="12.5" rx="2" /><path d="M3 8.5h14M7 3v3M13 3v3" /></svg>
        {title}
      </PopoverButton>
      <PopoverPanel anchor="bottom start" className="z-50 mt-1.5 w-[17rem] rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_16px_40px_rgba(15,40,60,0.18)]">
        {({ close }) => (
          <>
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => setYear(year - 1)} aria-label={t("prev")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">‹</button>
              <b className="text-[14px] text-[#0b1f3a]">{year}</b>
              <button type="button" onClick={() => setYear(year + 1)} aria-label={t("next")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">›</button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {months.map((label, i) => {
                const ym = `${year}-${String(i + 1).padStart(2, "0")}`;
                const on = ym === value;
                return (
                  <button key={ym} type="button" onClick={() => { close(); router.push(`${base}?m=${ym}&n=${n}`); }}
                    className={`rounded-lg py-2 text-[13px] font-semibold capitalize ${on ? "bg-[#0b1f3a] text-white" : "text-slate-700 hover:bg-slate-100"}`}>{label}</button>
                );
              })}
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-slate-500">{t("pickHint")}</p>
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
}

// Paso 11.9e · Círculo de categorías del resumen
const DONUT = ["#e11d48", "#ea580c", "#d97706", "#7c3aed", "#2563eb", "#64748b"];
function CatDonut({ rows, total, n, label }: { rows: number[]; total: number; n: number; label: string }) {
  const r = 38, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg viewBox="0 0 100 100" className="h-[110px] w-[110px] shrink-0" aria-hidden="true">
      <circle cx="50" cy="50" r={r} fill="none" stroke="#eef2f4" strokeWidth="12" />
      {total > 0 && rows.map((v, i) => { const len = (v / total) * c; const el = <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={DONUT[i % DONUT.length]} strokeWidth="12" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 50 50)" />; acc += len; return el; })}
      <text x="50" y="52" textAnchor="middle" fontSize="18" fontWeight="700" fill="#0b1f3a">{n}</text>
      <text x="50" y="65" textAnchor="middle" fontSize="8" fill="#64748b">{label}</text>
    </svg>
  );
}

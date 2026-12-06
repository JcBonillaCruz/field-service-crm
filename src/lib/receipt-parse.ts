// =====================================================================
// Paso 11.4 · Lee el texto de un recibo o factura de proveedor (lo que devuelve Google Vision)
// y saca: proveedor, fecha, total, subtotal, impuesto, renglones, número y últimos 4 de la tarjeta.
// Funciona con filas reconstruidas (palabras agrupadas por altura) y, si no, con las líneas sueltas.
// =====================================================================

export type ReceiptLine = { d: string; q?: number; a: number };
export type ReceiptScan = {
  vendor: string | null; date: string | null; time: string | null; total: number | null; subtotal: number | null; tax: number | null;
  reference: string | null; last4: string | null; payMode: string | null; category: string | null; lines: ReceiptLine[];
};

const MONEY = /(?:^|[\s$:*])-?\$?\s?(\d{1,3}(?:,\d{3})+|\d+)[.,](\d{2})(?![\d%])/g;
const r2 = (n: number) => Math.round(n * 100) / 100;

// Montos de una fila (en orden). "1,234.56" → 1234.56. Ignora porcentajes y números de cantidad sin centavos.
export function amountsIn(s: string): number[] {
  const out: number[] = [];
  for (const m of Array.from(s.matchAll(MONEY))) {
    const v = Number(`${m[1].replace(/,/g, "")}.${m[2]}`);
    if (Number.isFinite(v) && v < 1_000_000) out.push(/-\$?\s?\d/.test(m[0]) || /\(\s*$/.test(s.slice(0, m.index ?? 0)) ? -v : v);
  }
  return out;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  ene: 1, abr: 4, ago: 8, dic: 12 };
const iso = (y: number, m: number, d: number) => {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

export function findDate(rows: string[], today = new Date().toISOString().slice(0, 10)): string | null {
  const found: { v: string; score: number }[] = [];
  rows.forEach((row, i) => {
    const s = row.toLowerCase();
    const labeled = /date|fecha|invoice dt|issued/.test(s) && !/due|vence|ship/.test(s);
    const push = (v: string | null) => { if (v && v <= today) found.push({ v, score: (labeled ? 10 : 0) - i * 0.01 }); };
    for (const m of Array.from(s.matchAll(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/g))) {
      // EE. UU. es mes/día; si así queda en el futuro o muy viejo y día/mes queda reciente (recibo en español), se usa día/mes
      const us = iso(Number(m[3]), Number(m[1]), Number(m[2])), dm = iso(Number(m[3]), Number(m[2]), Number(m[1]));
      const age = (v: string | null) => (v ? (Date.parse(today) - Date.parse(v)) / 864e5 : Infinity);
      push(us && age(us) >= 0 && age(us) <= 60 ? us : dm && age(dm) >= 0 && age(dm) <= 60 ? dm : us);
    }
    for (const m of Array.from(s.matchAll(/\b(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})\b/g))) push(iso(Number(m[1]), Number(m[2]), Number(m[3])));
    for (const m of Array.from(s.matchAll(/\b([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(20\d{2})\b/g))) { const mo = MONTHS[m[1].slice(0, 4)] ?? MONTHS[m[1].slice(0, 3)]; if (mo) push(iso(Number(m[3]), mo, Number(m[2]))); }
    for (const m of Array.from(s.matchAll(/\b(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(20\d{2})\b/g))) { const mo = MONTHS[m[2].slice(0, 4)] ?? MONTHS[m[2].slice(0, 3)]; if (mo) push(iso(Number(m[3]), mo, Number(m[1]))); }
  });
  found.sort((a, b) => b.score - a.score);
  return found[0]?.v ?? null;
}

// Paso 10.5b · Hora impresa en el recibo → "HH:MM" (24 h). Prefiere la fila de la fecha o la que dice "time/hora".
export function findTime(rows: string[]): string | null {
  const found: { v: string; score: number }[] = [];
  rows.forEach((row, i) => {
    const s = row.toLowerCase();
    if (/due|vence|open|abierto|hours|horario|mon|lun\b/.test(s) && !/time|hora/.test(s)) return; // horario de la tienda
    const near = (/time|hora/.test(s) ? 10 : 0) + (/\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|20\d{2}[/\-.]\d/.test(s) ? 6 : 0);
    for (const m of Array.from(s.matchAll(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s?m?\.?(?![\d.,])/g))) {
      let h = Number(m[1]); const mi = Number(m[2]);
      if (mi > 59 || h > 23) continue;
      if (m[3] === "p" && h < 12) h += 12;
      if (m[3] === "a" && h === 12) h = 0;
      found.push({ v: `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`, score: near + (m[3] ? 3 : 0) - i * 0.01 });
    }
  });
  found.sort((a, b) => b.score - a.score);
  return found[0]?.v ?? null;
}

// Proveedores conocidos de DFW / EE. UU. → nombre bonito + categoría de Gastos
const KNOWN: [RegExp, string, string][] = [
  [/home\s*depot/i, "The Home Depot", "Materials & Supplies"], [/lowe'?s/i, "Lowe's", "Materials & Supplies"],
  [/ferguson/i, "Ferguson", "Materials & Supplies"], [/johnstone/i, "Johnstone Supply", "Materials & Supplies"],
  [/carrier\s*enterprise/i, "Carrier Enterprise", "Materials & Supplies"], [/goodman/i, "Goodman", "Materials & Supplies"],
  [/watsco|gemaire|baker\s*distributing/i, "", "Materials & Supplies"], [/r\.?e\.?\s*michel/i, "R.E. Michel", "Materials & Supplies"],
  [/sherwin/i, "Sherwin-Williams", "Materials & Supplies"], [/menards/i, "Menards", "Materials & Supplies"], [/ace\s*hardware/i, "Ace Hardware", "Materials & Supplies"],
  [/harbor\s*freight/i, "Harbor Freight", "Equipment & Tools"], [/grainger/i, "Grainger", "Materials & Supplies"],
  [/sam'?s\s*club/i, "Sam's Club", "Materials & Supplies"], [/costco/i, "Costco", "Materials & Supplies"], [/walmart|wal-mart/i, "Walmart", "Materials & Supplies"],
  [/dollar\s*general/i, "Dollar General", "Materials & Supplies"], [/target/i, "Target", "Materials & Supplies"],
  [/quik\s*trip|\bqt\b/i, "QuikTrip", "Fuel & Vehicle"], [/shell/i, "Shell", "Fuel & Vehicle"], [/exxon|mobil/i, "Exxon Mobil", "Fuel & Vehicle"],
  [/chevron/i, "Chevron", "Fuel & Vehicle"], [/valero/i, "Valero", "Fuel & Vehicle"], [/race\s*trac/i, "RaceTrac", "Fuel & Vehicle"],
  [/murphy\s*(usa|express)/i, "Murphy USA", "Fuel & Vehicle"], [/7-?eleven/i, "7-Eleven", "Fuel & Vehicle"], [/buc-?ee'?s/i, "Buc-ee's", "Fuel & Vehicle"],
  [/texaco/i, "Texaco", "Fuel & Vehicle"], [/circle\s*k/i, "Circle K", "Fuel & Vehicle"], [/love'?s\s*travel/i, "Love's", "Fuel & Vehicle"],
  [/auto\s*zone/i, "AutoZone", "Fuel & Vehicle"], [/o'?reilly/i, "O'Reilly Auto Parts", "Fuel & Vehicle"], [/advance\s*auto/i, "Advance Auto Parts", "Fuel & Vehicle"],
  [/jiffy\s*lube|discount\s*tire|firestone/i, "", "Fuel & Vehicle"],
  [/staples/i, "Staples", "Office Supplies"], [/office\s*depot|officemax/i, "Office Depot", "Office Supplies"],
  [/mcdonald|whataburger|chick-?fil|taco\s*bell|subway|starbucks|wendy'?s|burger\s*king|sonic\s*drive|restaurant|taqueria|grill|cafe\b|pizza|kitchen/i, "", "Meals & Travel"],
  [/u-?haul|enterprise\s*rent/i, "", "Fuel & Vehicle"], [/landfill|waste\s*management|republic\s*services|transfer\s*station/i, "", "Disposal & Dump Fees"],
  [/uniform|cintas|red\s*kap/i, "", "Uniforms & Safety"],
];

const NOT_VENDOR = /receipt|invoice|factura|recibo|store\s*#|welcome|thank|customer|copy|order|www\.|\.com|tel|phone|fax|^\d|street|\bst\b|\bave\b|\bblvd\b|\brd\b|\bdr\b|\bhwy\b|suite|tx\s*\d{5}|\d{3}[-.)\s]\d{3}[-.\s]\d{4}|date|time|cashier|register|sale\b|^total|^sub/i;

export function findVendor(rows: string[]): { vendor: string | null; category: string | null } {
  const head = rows.slice(0, 12).join(" \n ");
  for (const [re, name, cat] of KNOWN) {
    const m = re.exec(head);
    if (m) return { vendor: name || titleCase(rowWith(rows, re) ?? m[0]), category: cat };
  }
  // Todo el recibo (a veces el logo no se lee y el nombre sale abajo, p. ej. "Thank you for shopping at …")
  const all = rows.join(" \n ");
  for (const [re, name, cat] of KNOWN) if (name && re.test(all)) return { vendor: name, category: cat };
  for (const row of rows.slice(0, 8)) {
    const s = row.replace(/[^A-Za-zÀ-ÿ0-9&'.,\- ]/g, " ").replace(/\s+/g, " ").trim();
    if (s.length < 3 || s.length > 48 || NOT_VENDOR.test(s) || amountsIn(s).length) continue;
    if ((s.match(/[A-Za-zÀ-ÿ]/g) ?? []).length < 3) continue;
    return { vendor: titleCase(s), category: null };
  }
  return { vendor: null, category: null };
}
function rowWith(rows: string[], re: RegExp) { const r = rows.slice(0, 12).find((x) => re.test(x)); return r ? r.replace(/\s+/g, " ").trim().slice(0, 48) : null; }
function titleCase(s: string) {
  const t = s.trim();
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|[\s\-/&(])([A-Za-zÀ-ÿ])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Llc|Inc|Hvac|Ac|Usa|Dba)\b/g, (w) => w.toUpperCase());
}

// Monto que va con una etiqueta: en la misma fila (el último) o, si no, en las 2 filas de abajo (recibos a dos columnas)
function labeled(rows: string[], label: RegExp, skip?: RegExp): number | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const s = rows[i];
    if (!label.test(s) || (skip && skip.test(s))) continue;
    const same = amountsIn(s);
    if (same.length) return Math.abs(same[same.length - 1]);
    for (let k = 1; k <= 2 && i + k < rows.length; k++) {
      const nx = rows[i + k];
      if (/[a-z]{4,}/i.test(nx.replace(/usd|\$/gi, ""))) break;
      const a = amountsIn(nx);
      if (a.length) return Math.abs(a[a.length - 1]);
    }
  }
  return null;
}

const NOT_LINE = /www\.|\.com|\btel\b|phone|fax|tx\s*\d{5}|\d{3}[-.)\s]\d{3}[-.\s]\d{4}|cashier|register|store\s*#|date|time|page\s*\d/i;
const STOP = /sub\s*-?\s*total|^\s*total|tax|amount\s*due|balance|change|cash|tender|visa|master|amex|discover|debit|credit|card|approved|auth|ref\s*#|savings|you\s*saved|points|rewards|thank|return\s*policy|items?\s*sold|count|payment/i;

export function parseReceipt(rows: string[], plain?: string): ReceiptScan {
  rows = rows.map((r) => r.replace(/\s+/g, " ").trim()).filter(Boolean);
  const text = rows.join("\n");
  const { vendor, category } = findVendor(rows);
  const date = findDate(rows);
  const time = findTime(rows);

  // Total: primero las etiquetas fuertes, luego "TOTAL" (no subtotal, ni total de impuesto o ahorro)
  const noise = /sub|tax|saving|saved|item|qty|count|discount|point|before|pre-?tax|tip\s*$/i;
  let total = labeled(rows, /grand\s*total|amount\s*due|balance\s*due|total\s*due|invoice\s*total|total\s*amount|importe\s*total|total\s*a\s*pagar/i)
    ?? labeled(rows, /\btotal\b/i, noise);
  const subtotal = labeled(rows, /sub\s*-?\s*total|subtotal|merchandise\s*total/i);
  let tax = labeled(rows, /sales\s*tax|\btax\b|impuesto|\biva\b/i, /tax\s*id|tax\s*exempt|pre-?tax|before\s*tax|non-?tax|taxable/i);
  if (tax != null && total != null && tax >= total) tax = null;
  // Sin etiqueta: el monto más grande que no sea efectivo entregado ni cambio
  if (total == null) {
    const cand = rows.filter((r) => !/cash|tender|change|cambio|efectivo|saving/i.test(r)).flatMap(amountsIn).filter((v) => v > 0);
    total = cand.length ? Math.max(...cand) : null;
  }
  if (total != null && subtotal != null && tax == null && total > subtotal && total - subtotal < subtotal * 0.2) tax = r2(total - subtotal);

  // Últimos 4 de la tarjeta
  let last4: string | null = null;
  const l4 = /(?:x{2,}|\*{2,}|•{2,}|#{2,}|ending\s*(?:in)?|acct\.?\s*#?:?\s*\.{0,3}|card\s*#?:?\s*\.{0,3}|last\s*4:?)\s*[x*•# ]*(\d{4})\b/i.exec(text);
  if (l4) last4 = l4[1];

  // Forma de pago (los valores son los de PAYMENT_MODES)
  const t = text.toLowerCase();
  let payMode: string | null = null;
  if (/debit/.test(t)) payMode = "Debit Card";
  else if (/visa|master\s*card|mastercard|amex|american\s*express|discover|credit/.test(t) || last4) payMode = "Credit Card";
  else if (/\bcheck\b|cheque/.test(t)) payMode = "Check";
  else if (/\bcash\b|efectivo/.test(t)) payMode = "Cash";

  // Número de factura / recibo / orden
  let reference: string | null = null;
  const ref = /(?:invoice|inv|receipt|order|ticket|trans(?:action)?|factura|recibo|po)\s*(?:no\.?|number|num|#|:)\s*:?\s*([A-Z0-9][A-Z0-9\-]{2,24})/i.exec(text);
  if (ref && /\d/.test(ref[1])) reference = ref[1];

  // Renglones: entre el encabezado y el subtotal, filas con descripción + monto al final
  const end = rows.findIndex((r) => /sub\s*-?\s*total|subtotal|^\s*total\b|amount\s*due|balance\s*due/i.test(r));
  const body = rows.slice(0, end > 0 ? end : rows.length);
  const lines: ReceiptLine[] = [];
  for (const r of body) {
    if (STOP.test(r) || NOT_LINE.test(r)) continue;
    const a = amountsIn(r);
    if (!a.length) continue;
    const amt = a[a.length - 1];
    let d = r.replace(MONEY, " ").replace(/\b\d{6,}\b/g, " ").replace(/\s[A-Z]{1,2}$/g, "").replace(/<[^>]{1,3}>/g, " ").replace(/[@$]/g, " ").replace(/\s+/g, " ").trim();
    let q: number | undefined;
    const qm = /^(\d{1,3})\s*[x@]?\s+(.+)$/i.exec(d) ?? /^(.+?)\s+(\d{1,3})\s*(?:@|x|ea|each)\s*$/i.exec(d);
    if (qm) { const n = Number(/^\d/.test(qm[1]) ? qm[1] : qm[2]); if (n > 0 && n < 1000) { q = n; d = (/^\d/.test(qm[1]) ? qm[2] : qm[1]).trim(); } }
    if ((d.match(/[A-Za-zÀ-ÿ]/g) ?? []).length < 2 || d.length > 80) continue;
    if (total != null && Math.abs(amt) > total + 0.01) continue;
    lines.push({ d: titleCase(d).slice(0, 80), ...(q && q > 1 ? { q } : {}), a: r2(amt) });
    if (lines.length >= 40) break;
  }

  const out: ReceiptScan = { vendor, date, time, total: total != null ? r2(total) : null, subtotal: subtotal != null ? r2(subtotal) : null, tax: tax != null ? r2(tax) : null,
    reference, last4, payMode, category, lines };
  // Si las filas no dieron total, se intenta con el texto sencillo de Google
  if (out.total == null && plain) {
    const alt = parseReceipt(plain.split("\n"));
    return { ...alt, vendor: out.vendor ?? alt.vendor, date: out.date ?? alt.date, time: out.time ?? alt.time };
  }
  return out;
}

// ---------- Filas a partir de las palabras de Vision (cada palabra con su caja) ----------
type V = { x: number; y: number };
export type VisionWord = { text: string; box: V[] };
export function rowsFromWords(words: VisionWord[]): string[] {
  const w = words.map((x) => {
    const ys = x.box.map((p) => p.y ?? 0), xs = x.box.map((p) => p.x ?? 0);
    return { t: x.text, x: Math.min(...xs), x2: Math.max(...xs), yc: (Math.min(...ys) + Math.max(...ys)) / 2, h: Math.max(1, Math.max(...ys) - Math.min(...ys)) };
  }).filter((x) => x.t && Number.isFinite(x.yc)).sort((a, b) => a.yc - b.yc);
  const rows: { yc: number; h: number; items: typeof w }[] = [];
  for (const it of w) {
    const row = rows.find((r) => Math.abs(r.yc - it.yc) < Math.min(r.h, it.h) * 0.55);
    if (row) { row.items.push(it); row.yc = (row.yc * (row.items.length - 1) + it.yc) / row.items.length; }
    else rows.push({ yc: it.yc, h: it.h, items: [it] });
  }
  return rows.sort((a, b) => a.yc - b.yc).map((r) => {
    const items = r.items.sort((a, b) => a.x - b.x);
    let s = "";
    items.forEach((it, i) => {
      if (i === 0) { s = it.t; return; }
      const gap = it.x - items[i - 1].x2;
      // Signos pegados ($ 12.50 → $12.50; 12 . 50 → 12.50) y espacio normal entre palabras
      s += gap < r.h * 0.25 && /^[.,:%)]|^\d/.test(it.t) && /[\d$.(]$/.test(s) ? it.t : ` ${it.t}`;
    });
    return s;
  });
}

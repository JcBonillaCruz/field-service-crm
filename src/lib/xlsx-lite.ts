import { makeZip } from "@/lib/zip-store";

// =====================================================================
// Paso 10.5j · Excel de verdad (.xlsx), hecho en el navegador sin paquetes extra.
// Varias hojas, encabezado con color, montos en dólares, fechas reales, filtros, encabezado fijo
// y lista para imprimir en horizontal a lo ancho de una hoja.
// =====================================================================
export type XCol = { label: string; width: number; kind?: "text" | "money" | "date" | "number" };
export type XVal = string | number | null | undefined;
export type XSheet = { name: string; title?: string; subtitle?: string; cols: XCol[]; rows: XVal[][]; total?: XVal[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const colName = (i: number) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
// "2026-12-06" → número de serie de Excel
const serial = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5; };

// Estilos: 0 normal · 1 encabezado · 2 dinero · 3 total texto · 4 total dinero · 5 título · 6 subtítulo · 7 fecha · 8 número
function styles(accent: string) {
  const a = accent.replace("#", "").toUpperCase();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;[Red]-&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="mm/dd/yyyy"/></numFmts>
<fonts count="5"><font><sz val="9"/><name val="Calibri"/></font><font><b/><sz val="9"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="9"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF${a}"/><name val="Calibri"/></font><font><sz val="9"/><color rgb="FF64748B"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${a}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill></fills>
<borders count="2"><border/><border><top style="thin"><color rgb="FF94A3B8"/></top></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf xfId="0" fontId="0" numFmtId="0" fillId="0" borderId="0"/>
<xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/>
<xf xfId="0" fontId="0" numFmtId="164" applyNumberFormat="1"/>
<xf xfId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf xfId="0" fontId="2" fillId="3" borderId="1" numFmtId="164" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"/>
<xf xfId="0" fontId="3" applyFont="1"/>
<xf xfId="0" fontId="4" applyFont="1"/>
<xf xfId="0" fontId="0" numFmtId="165" applyNumberFormat="1"/>
<xf xfId="0" fontId="0" numFmtId="1" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function sheetXml(sh: XSheet) {
  const rows: string[] = [];
  let r = 0;
  const cell = (c: number, v: XVal, style: number, kind?: XCol["kind"]) => {
    const ref = `${colName(c)}${r}`;
    if (v == null || v === "") return style ? `<c r="${ref}" s="${style}"/>` : "";
    if (kind === "date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return `<c r="${ref}" s="${style || 7}"><v>${serial(v)}</v></c>`;
    if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
  };
  if (sh.title) { r++; rows.push(`<row r="${r}" ht="20" customHeight="1">${cell(0, sh.title, 5)}</row>`); }
  if (sh.subtitle) { r++; rows.push(`<row r="${r}">${cell(0, sh.subtitle, 6)}</row>`); }
  if (sh.title || sh.subtitle) { r++; rows.push(`<row r="${r}"/>`); }
  r++; const head = r;
  rows.push(`<row r="${r}">${sh.cols.map((c, i) => cell(i, c.label, 1)).join("")}</row>`);
  const styleOf = (k?: XCol["kind"]) => (k === "money" ? 2 : k === "date" ? 7 : k === "number" ? 8 : 0);
  for (const row of sh.rows) { r++; rows.push(`<row r="${r}">${sh.cols.map((c, i) => cell(i, row[i], styleOf(c.kind), c.kind)).join("")}</row>`); }
  const last = r;
  if (sh.total) { r++; rows.push(`<row r="${r}">${sh.cols.map((c, i) => cell(i, sh.total![i], c.kind === "money" ? 4 : 3)).join("")}</row>`); }
  const lastCol = colName(sh.cols.length - 1);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="13"/>
<cols>${sh.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rows.join("")}</sheetData>
${sh.rows.length ? `<autoFilter ref="A${head}:${lastCol}${last}"/>` : ""}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<printOptions gridLines="0"/>
</worksheet>`.replace("<printOptions gridLines=\"0\"/>\n</worksheet>", "</worksheet>");
}

export function makeXlsx(sheets: XSheet[], accent = "#0b1f3a"): Blob {
  const enc = new TextEncoder();
  const names = sheets.map((s, i) => (s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || `Hoja ${i + 1}`));
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
</workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: styles(accent) },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ];
  const blob = makeZip(files.map((f) => ({ name: f.name, data: enc.encode(f.data) })));
  return new Blob([blob], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

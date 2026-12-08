// =====================================================================
// Paso C.0p · Leer un Excel (.xlsx) en el navegador, sin paquetes extra.
// Sirve para importar clientes exportados de QuickBooks, Jobber, Housecall Pro, Zoho o Excel/Google Sheets.
// Lee la PRIMERA hoja y devuelve sus renglones como texto (igual que el lector de CSV).
// Un .xlsx es un ZIP: se busca cada archivo en el directorio central y se descomprime con DecompressionStream.
// =====================================================================

type Entry = { name: string; method: number; compSize: number; offset: number };

function entries(buf: ArrayBuffer): Entry[] {
  const v = new DataView(buf);
  // Fin del directorio central (firma 0x06054b50), buscando desde el final
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not-zip");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out: Entry[] = [];
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const compSize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    out.push({ name, method, compSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function readEntry(buf: ArrayBuffer, e: Entry): Promise<string> {
  const v = new DataView(buf);
  const nameLen = v.getUint16(e.offset + 26, true), extraLen = v.getUint16(e.offset + 28, true);
  const start = e.offset + 30 + nameLen + extraLen;
  const raw = new Uint8Array(buf, start, e.compSize);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8) throw new Error("zip-method");
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(stream).text();
}

const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/[0-9]/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

export async function readXlsx(file: File): Promise<string[][]> {
  const buf = await file.arrayBuffer();
  const list = entries(buf);
  const find = (n: string) => list.find((e) => e.name === n);
  const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");

  // Textos compartidos
  const shared: string[] = [];
  const ss = find("xl/sharedStrings.xml");
  if (ss) xml(await readEntry(buf, ss)).querySelectorAll("si").forEach((si) => shared.push(Array.from(si.querySelectorAll("t")).map((t) => t.textContent ?? "").join("")));

  // Primera hoja (según el libro; si no, sheet1.xml o la primera que haya)
  let sheetPath = "";
  const wb = find("xl/workbook.xml"), rels = find("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const first = xml(await readEntry(buf, wb)).querySelector("sheet");
    const rid = first?.getAttribute("r:id") ?? first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const target = rid ? Array.from(xml(await readEntry(buf, rels)).querySelectorAll("Relationship")).find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target") : null;
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = find(sheetPath) ?? find("xl/worksheets/sheet1.xml") ?? list.find((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name));
  if (!sheet) throw new Error("no-sheet");

  const rows: string[][] = [];
  xml(await readEntry(buf, sheet)).querySelectorAll("sheetData > row").forEach((r) => {
    const cells: string[] = [];
    r.querySelectorAll("c").forEach((c, i) => {
      const ref = c.getAttribute("r");
      const idx = ref ? colIndex(ref) : i;
      const type = c.getAttribute("t");
      let val = "";
      if (type === "s") val = shared[Number(c.querySelector("v")?.textContent ?? -1)] ?? "";
      else if (type === "inlineStr") val = Array.from(c.querySelectorAll("is t")).map((t) => t.textContent ?? "").join("");
      else val = c.querySelector("v")?.textContent ?? "";
      while (cells.length < idx) cells.push("");
      cells[idx] = val;
    });
    rows.push(cells);
  });
  // Quitar renglones vacíos al final y emparejar el ancho con el encabezado
  while (rows.length && rows[rows.length - 1].every((x) => !x.trim())) rows.pop();
  const width = rows[0]?.length ?? 0;
  return rows.filter((r) => r.some((x) => x.trim())).map((r) => { const a = r.slice(0, Math.max(width, r.length)); while (a.length < width) a.push(""); return a; });
}

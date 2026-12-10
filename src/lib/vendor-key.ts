// =====================================================================
// Paso 10.5 · Mismo proveedor aunque el recibo lo escriba distinto:
//   "THE HOME DEPOT #6512", "Home Depot 0512", "homedepot.com" → "home depot"
// Quita "the", números de tienda, signos y terminaciones de empresa (inc, llc, store…).
// =====================================================================
const STOP = new Set(["the", "inc", "llc", "co", "corp", "company", "store", "stores", "station", "#", "ltd", "usa", "us", "tx", "texas", "com", "www"]);
const ALIAS: Record<string, string> = { homedepot: "home depot", "the home depot": "home depot", lowes: "lowe's", "lowe s": "lowe's", qt: "quiktrip", walmartcom: "walmart" };

export function vendorKey(raw: string | null | undefined): string {
  if (!raw) return "";
  let s = raw.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/https?:\/\//g, "").replace(/\.(com|net|org)\b/g, "")
    .replace(/[#*]\s*\d+/g, " ").replace(/\b\d{2,}\b/g, " ").replace(/[^a-z0-9' &]+/g, " ").replace(/\s+/g, " ").trim();
  s = s.split(" ").filter((w) => w && !STOP.has(w)).join(" ");
  const flat = s.replace(/[\s']/g, "");
  return ALIAS[s] ?? ALIAS[flat] ?? s;
}

// Nombre bonito para mostrar: el más usado de los que caen en la misma llave
export function vendorLabel(names: string[]): string {
  const count = new Map<string, number>();
  names.filter(Boolean).forEach((n) => { const k = n.trim(); count.set(k, (count.get(k) ?? 0) + 1); });
  const best = Array.from(count.entries()).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] ?? "";
  // "THE HOME DEPOT #6512" → "Home Depot"
  const k = vendorKey(best);
  return k ? k.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/'S\b/g, "'s") : best;
}

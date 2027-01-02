// =====================================================================
// 2 ene 2027 · La base guarda los avisos en inglés; la campanita los muestra en el idioma de la persona.
// Lo que no esté en la lista se muestra tal cual. Nombres de clientes y notas no se tocan.
// =====================================================================
const DAYS: Record<string, string> = { Monday: "lunes", Tuesday: "martes", Wednesday: "miércoles", Thursday: "jueves", Friday: "viernes", Saturday: "sábado", Sunday: "domingo", Mon: "lun", Tue: "mar", Wed: "mié", Thu: "jue", Fri: "vie", Sat: "sáb", Sun: "dom" };
const MON: Record<string, string> = { January: "enero", February: "febrero", March: "marzo", April: "abril", May: "mayo", June: "junio", July: "julio", August: "agosto", September: "septiembre", October: "octubre", November: "noviembre", December: "diciembre", Jan: "ene", Feb: "feb", Mar: "mar", Apr: "abr", Jun: "jun", Jul: "jul", Aug: "ago", Sep: "sep", Oct: "oct", Nov: "nov", Dec: "dic" };
const MODES: Record<string, string> = { cash: "efectivo", check: "cheque" };
const docEs: Record<string, string> = { Quote: "Cotización", Invoice: "Factura", "Service report": "Reporte de servicio", Email: "Correo" };
type Rule = [RegExp, string | ((...m: string[]) => string)];
const TITLES: Rule[] = [
  [/^BrightPro replied to your ticket$/, "BrightPro contestó tu ticket"], [/^BrightPro replied to your idea$/, "BrightPro contestó tu idea"],
  [/^Email opened by the customer$/, "El cliente abrió el correo"],
  [/^(Quote|Invoice|Service report) (?:viewed|opened) by the customer$/, (_, d) => `El cliente vio ${d === "Service report" ? "el reporte de servicio" : d === "Quote" ? "la cotización" : "la factura"}`],
  [/^Quote accepted and signed by the customer$/, "El cliente aceptó y firmó la cotización"],
  [/^Quote accepted by the customer$/, "El cliente aceptó la cotización"],
  [/^Quote declined by the customer$/, "El cliente rechazó la cotización"],
  [/^Customer opened the online payment page$/, "El cliente abrió la página de pago"],
  [/^Customer will pay (\$[\d,.]+) by (.+)$/, (_, a, m) => `El cliente va a pagar ${a} con ${MODES[m.toLowerCase()] ?? m}`],
  [/^(\$[\d,.]+) paid online by the customer$/, "El cliente pagó $1 en línea"],
  [/^Bank payment of (\$[\d,.]+) started by the customer$/, "El cliente empezó un pago de banco de $1"],
  [/^Invoice overdue by (\d+) days?$/, (_, n) => `Factura vencida hace ${n} ${n === "1" ? "día" : "días"}`],
  [/^Invoice due today$/, "La factura vence hoy"],
  [/^Invoice due in (\d+) days?$/, (_, n) => `La factura vence en ${n} ${n === "1" ? "día" : "días"}`],
  [/^Payment past due: (.+)$/, "Pago atrasado: $1"], [/^Payment due today: (.+)$/, "Pago de hoy: $1"],
  [/^Payment due in (\d+) days?: (.+)$/, (_, n, x) => `Pago en ${n} ${n === "1" ? "día" : "días"}: ${x}`],
  [/^Out of stock: (.+)$/, "Agotado: $1"], [/^Low stock: (.+)$/, "Poco inventario: $1"],
  [/^(\S+ )?New job: (.+)$/, (_, e, x) => `${e ?? ""}Trabajo nuevo: ${x}`], [/^(\S+ )?Job moved: (.+)$/, (_, e, x) => `${e ?? ""}Cambió la fecha: ${x}`],
  [/^(\S+ )?Job cancell?ed: (.+)$/, (_, e, x) => `${e ?? ""}Trabajo cancelado: ${x}`],
  [/^(\S+ )?New lead: (.+)$/, (_, e, x) => `${e ?? ""}Nuevo prospecto: ${x}`], [/^(\S+ )?After-hours job: (.+)$/, (_, e, x) => `${e ?? ""}Trabajo fuera de horario: ${x}`],
  [/^(\S+ )?(.+) is on the way to (.+)$/, (_, e, a, b) => `${e ?? ""}${a} va en camino con ${b}`],
  [/^(✅ )?(.+) finished (.+)$/, (_, e, a, b) => `${e ?? ""}${a} terminó con ${b}`], [/^(🔧 )?(.+) started (.+)$/, (_, e, a, b) => `${e ?? ""}${a} empezó con ${b}`],
  [/^(\S+ )?(.+) design approved$/, (_, e, a) => `${e ?? ""}${a}: diseño aprobado`],
  [/^Your route for (.+) changed$/, (_, d) => `Cambió tu ruta del ${when(d)}`], [/^Your pool route changed$/, "Cambió tu ruta de albercas"],
  [/^(\S+ )?Restock ready$/, "✅ Surtido listo"], [/^(\S+ )?Restock request$/, "🚚 Piden surtir"], [/^(\S+ )?Inventory count reversed$/, "↩️ Se deshizo un conteo de inventario"],
];
// "Monday, December 28" → "lunes 28 de diciembre" · "Dec 28" → "28 dic"
function when(x: string) {
  return x
    .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun), (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})\b/g, (_, d, m, n) => `${DAYS[d]} ${n} de ${MON[m]}`)
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g, (_, d, m, n) => `${DAYS[d]} ${n} ${MON[m]}`)
    .replace(/(\d{1,2}:\d{2}) AM\b/g, "$1 a.m.").replace(/(\d{1,2}:\d{2}) PM\b/g, "$1 p.m.");
}
const BODIES: Rule[] = [
  [/^(Quote|Invoice)$/, (_, d) => docEs[d]], [/^Not scheduled yet$/, "Todavía sin fecha"], [/^Ready to invoice/, "Listo para facturar"],
  [/, arriving between (.+?) – /, ", llega entre $1 y "], [/, arriving at /, ", llega a las "], [/^Arriving around /, "Llega como a las "],
  [/outside business hours\. Decide if you charge an after-hours fee\.$/, "fuera de horario. Decide si cobras un cargo extra."],
  [/ signed the design for (.+)\. You can move it to Cutting\.$/, " firmó el diseño de $1. Ya lo puedes pasar a Corte."],
  [/ (\d+(?:\.\d+)?) left \(alert at (\d+(?:\.\d+)?)\)$/, " quedan $1 (avisa en $2)"], [/ still owed$/, " por pagar"], [/^Estimate · /, "Estimado · "],
];
const put = (x: string, rules: Rule[]) => rules.reduce((s, [re, to]) => (typeof to === "string" ? s.replace(re, to) : s.replace(re, (...m) => to(...(m.slice(0, -2) as string[])))), x);
export function noticeEs<T extends { title: string; body: string }>(n: T): T {
  const rule = TITLES.find(([re]) => re.test(n.title));
  return { ...n, title: rule ? put(n.title, [rule]) : n.title, body: when(put(n.body, BODIES)) };
}

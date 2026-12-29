import type { Lang } from "@/lib/seo-portal";
import type { Channel } from "@/lib/seo-data";
import type { Cat } from "@/lib/seo-speed";
import { Goal, Item, Page, SVC, pageText } from "@/lib/seo-strategy";
import type { Service } from "@/lib/seo-local";

// =====================================================================
// Paso M.5e · Textos del reporte en PDF. Van en el idioma del CLIENTE (la pantalla puede estar en el otro), por eso no salen de messages/*.json.
// Nunca se promete un lugar.
// =====================================================================
type V = Record<string, string | number>;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const s1 = (n: number, one: string, many: string) => (Math.abs(n) === 1 ? one : many);

const ES = {
  kind: "Reporte de SEO local", page: (a: number, b: number) => `Hoja ${a} de ${b}`, by: "Hecho con BrightPro", to: "al",
  up: "Tu negocio va subiendo en Google", flat: "Así va tu negocio en Google",
  before: (n: string) => `antes ${n}`, ring: { clicks: "Clics de Google", views: "Veces que saliste", visits: "Visitas a tu web", map: "Lugar en el mapa" } as Record<string, string>,
  mapT: (k: string) => `Tu lugar en el mapa: «${k}»`, mapS: "Cada círculo es un punto de la zona y el lugar en que sales ahí", was: "Antes", now: "Ahora", avg: (n: number) => `promedio ${n}`, top3: "del mapa ya en los 3 primeros", bands: ["1 a 3", "4 a 10", "11 a 20", "Más de 20"],
  dayT: "Google, día por día", dayS: "Morado: veces que saliste · Azul: clics", times: (n: string) => `${n} veces`, clicks: (n: string) => `${n} clics`,
  fromT: "De dónde llegaron", visits: "visitas", ch: { direct: "Entraron directo", organic: "Buscadores", social: "Redes sociales", gbp: "Ficha de Google", ads: "Anuncios", referral: "Otras páginas", other: "Otros" } as Record<Channel, string>,
  winT: "Quién te gana y con qué palabras", winS: "Lugar promedio en el mapa: mientras más a la izquierda, mejor", scanOf: (d: string) => `escaneo del ${d}`, you: "Tú", them: "El que va arriba o te sigue", first: (n: string) => `Vas primero. Sigue ${n}`, tie: (n: string) => `Vas empatado con ${n}`, above: (n: string) => `Arriba: ${n}`,
  opT: "Dónde hay oportunidad", opS: "Lo que la gente ya busca en Google y todavía no te trae clics", timesW: "veces", spots: (a: number, b: number) => (a === b ? `Lugar ${a}` : `Lugar ${a} a ${b}`), opFix: "Mejorar la página que ya existe", opCity: (x: string) => `Reforzar la página de ${x}`, opNew: "Crear su página",
  spT: "Tu página web, según Google", spS: (dev: string, d: string) => `PageSpeed en ${dev === "m" ? "el celular" : "la computadora"} · ${d} · de 100 puntos`, cats: { performance: "Rendimiento", accessibility: "Accesibilidad", "best-practices": "Buenas prácticas", seo: "SEO" } as Record<Cat, string>,
  didT: "Lo que hicimos este mes", didS: "Del plan de trabajo", done: "Terminado", doing: "En camino", more: (n: number) => `y ${n} más`, x: (n: number) => `${n} veces`,
  planT: "La estrategia para los próximos 90 días", days: "días", goal: "Meta", range: (a: number, b: number) => `${a} a ${b}`, steps: (n: number) => `${n} pasos`,
  keepT: "Lo que no vamos a tocar", needT: "Lo que necesitamos de ti",
  note: "Las metas son lo que buscamos, no una promesa: Google decide los lugares.", noteB: (n: number) => `«Antes» son los ${n} días anteriores.`, src: "Fuentes",
  need: { approve: (n: number) => (n === 1 ? "Aprobar lo que te mandamos" : `Aprobar ${n} cosas que te mandamos`), access: (x: string) => `Darnos acceso: ${x}`, photos: (n: number) => (n ? `${n} ${s1(n, "foto real", "fotos reales")} de tus trabajos` : "Fotos reales de tus trabajos"), quiz: "Contestar el cuestionario", reviews: "Pedir una reseña al terminar cada trabajo" },
  msg: {
    upLead: (k: string, n: number, t: string) => `«${cap(k)}» subió ${n} ${s1(n, "lugar", "lugares")} en el mapa ${t}. Ahora toca mantenerlo.`, up: (k: string, n: number, t: string) => `«${cap(k)}» subió ${n} ${s1(n, "lugar", "lugares")} en el mapa ${t}. Vamos por más.`,
    clicks: (a: string, b: string) => `Google te trajo ${a} clics, contra ${b} en el periodo anterior.`, plain: "Esto es lo que pasó, lo que hicimos y lo que sigue.", week: "en una semana", days: (n: number) => `en ${n} días`, since: (d: string) => `desde el ${d}`,
  },
  mail: { subj: (m: string) => `Tu reporte de ${m}`, hi: (n: string) => `Hola ${n}, aquí está tu reporte. Va adjunto en PDF.`, btn: "Abrir mi enlace", foot: "Este enlace es solo tuyo, no lo compartas.", report: "Reporte", note: "Mensaje" }, file: "reporte-seo",
};
export type PdfText = typeof ES;
const EN: PdfText = {
  kind: "Local SEO report", page: (a, b) => `Page ${a} of ${b}`, by: "Made with BrightPro", to: "to",
  up: "Your business is climbing on Google", flat: "How your business is doing on Google",
  before: (n) => `before ${n}`, ring: { clicks: "Clicks from Google", views: "Times you showed up", visits: "Website visits", map: "Spot on the map" },
  mapT: (k) => `Your spot on the map: “${k}”`, mapS: "Each circle is a point in your area and the spot where you show up there", was: "Before", now: "Now", avg: (n) => `average ${n}`, top3: "of the map already in the top 3", bands: ["1 to 3", "4 to 10", "11 to 20", "Over 20"],
  dayT: "Google, day by day", dayS: "Purple: times you showed up · Blue: clicks", times: (n) => `${n} times`, clicks: (n) => `${n} clicks`,
  fromT: "Where they came from", visits: "visits", ch: { direct: "Came directly", organic: "Search engines", social: "Social media", gbp: "Google profile", ads: "Ads", referral: "Other websites", other: "Other" },
  winT: "Who beats you, and on which keywords", winS: "Average spot on the map: the further left, the better", scanOf: (d) => `scan from ${d}`, you: "You", them: "The one above you or right behind", first: (n) => `You're first. Next is ${n}`, tie: (n) => `You're tied with ${n}`, above: (n) => `Above you: ${n}`,
  opT: "Where there's opportunity", opS: "What people already search on Google that doesn't bring you clicks yet", timesW: "times", spots: (a, b) => (a === b ? `Spot ${a}` : `Spots ${a} to ${b}`), opFix: "Improve the page you already have", opCity: (x) => `Strengthen the ${x} page`, opNew: "Create its page",
  spT: "Your website, according to Google", spS: (dev, d) => `PageSpeed on ${dev === "m" ? "phones" : "computers"} · ${d} · out of 100`, cats: { performance: "Performance", accessibility: "Accessibility", "best-practices": "Best practices", seo: "SEO" },
  didT: "What we did this month", didS: "From the work plan", done: "Finished", doing: "In progress", more: (n) => `and ${n} more`, x: (n) => `${n} times`,
  planT: "The strategy for the next 90 days", days: "days", goal: "Goal", range: (a, b) => `${a} to ${b}`, steps: (n) => `${n} steps`,
  keepT: "What we won't touch", needT: "What we need from you",
  note: "Goals are what we aim for, not a promise: Google decides the rankings.", noteB: (n) => `“Before” means the previous ${n} days.`, src: "Sources",
  need: { approve: (n) => (n === 1 ? "Approve what we sent you" : `Approve ${n} things we sent you`), access: (x) => `Give us access: ${x}`, photos: (n) => (n ? `${n} real ${s1(n, "photo", "photos")} of your jobs` : "Real photos of your jobs"), quiz: "Answer the questionnaire", reviews: "Ask for a review after every job" },
  msg: {
    upLead: (k, n, t) => `“${cap(k)}” climbed ${n} ${s1(n, "spot", "spots")} on the map ${t}. Now we protect it.`, up: (k, n, t) => `“${cap(k)}” climbed ${n} ${s1(n, "spot", "spots")} on the map ${t}. We're going for more.`,
    clicks: (a, b) => `Google brought you ${a} clicks, up from ${b} in the previous period.`, plain: "Here's what happened, what we did and what comes next.", week: "in one week", days: (n) => `in ${n} days`, since: (d) => `since ${d}`,
  },
  mail: { subj: (m) => `Your ${m} report`, hi: (n) => `Hi ${n}, here's your report. The PDF is attached.`, btn: "Open my link", foot: "This link is only for you, please don't share it.", report: "Report", note: "Message" }, file: "seo-report",
};
export const pdfText = (lang: Lang): PdfText => (lang === "es" ? ES : EN);

// Nombre corto de un grupo de búsquedas: «Mudanza», «Carrollton»
export const topicOf = (p: Page, lang: Lang) => cap(p.k === "svc" ? SVC[p.x as Service]?.[lang === "es" ? 0 : 1] ?? p.x : p.x);

// Las frases de la estrategia que salen en la hoja, en el idioma del cliente
export function phrase(k: "first" | "then" | "only", x: Item, lang: Lang): string {
  const es = lang === "es", v = (x.v ?? {}) as V, p = x.page ? pageText(x.page, es) : "";
  if (k === "first") return x.key === "lead" ? (es ? `Primero asegurar «${v.x}».` : `First, protect “${v.x}”.`) : es ? `Primero ganar «${v.x}», que está cerca.` : `First, win “${v.x}”, which is close.`;
  const s = x.key === "rival" ? (es ? `mejorar la ${p} para quitarle terreno a ${v.n}.` : `improve the ${p} to take ground from ${v.n}.`) : x.key === "views" ? (es ? `mejorar la ${p}, que ya sale en Google y casi no recibe clics.` : `improve the ${p}, which shows on Google but gets almost no clicks.`) : es ? `crear la ${p}, porque ya la buscan.` : `create the ${p}, because people already search for it.`;
  return k === "then" ? (es ? `Después ${s}` : `Then ${s}`) : cap(s);
}
export function goalText(g: Goal, lang: Lang): string {
  const es = lang === "es", v = (g.v ?? {}) as V, n = Number(v.n);
  switch (g.key) {
    case "contacts": return es ? "Saber cuántos contactos llegan" : "Know how many contacts come in";
    case "word": return es ? `«${cap(String(v.x))}» en ${n} o mejor` : `“${cap(String(v.x))}” at ${n} or better`;
    case "clicks": return es ? `${n} clics de Google en 28 días` : `${n} clicks from Google in 28 days`;
    case "ten": return es ? `${n} ${s1(n, "palabra", "palabras")} en el top 10 del mapa` : `${n} ${s1(n, "keyword", "keywords")} in the map's top 10`;
    case "stay": return es ? "Mantener todas las palabras en el top 10" : "Keep every keyword in the top 10";
    default: return es ? "Terminar los pasos de esta etapa" : "Finish this stage's steps";
  }
}
export function keepText(x: Item, lang: Lang): string {
  const es = lang === "es", v = (x.v ?? {}) as V;
  switch (x.key) {
    case "text": return es ? `El texto que hoy trae «${v.x}»` : `The text that brings “${v.x}” today`;
    case "textLead": return es ? `Lo que ya funciona en «${v.x}»` : `What already works for “${v.x}”`;
    case "catLock": return es ? "La categoría principal de tu ficha" : "Your profile's main category";
    case "catUp": return es ? "La categoría y el horario de tu ficha" : "Your profile's category and hours";
    case "cat": return es ? "La categoría y el nombre de tu ficha" : "Your profile's category and name";
    default: return es ? "Las direcciones de tus páginas (URL)" : "Your page addresses (URLs)";
  }
}

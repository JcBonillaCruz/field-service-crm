// El navegador solo recibe los textos de su idioma: si al español le falta una frase, la subida se detiene y dice cuál.
// (Los formularios de fábrica traen su inglés en el código, por eso al inglés no se le exige lo mismo.)
import { readFileSync } from "node:fs";
const [en, es] = ["en", "es"].map((l) => JSON.parse(readFileSync(new URL(`../src/messages/${l}.json`, import.meta.url), "utf8")));
const miss = (a, b, p = "") => Object.entries(a).flatMap(([k, v]) => (!(k in b) ? [p + k] : typeof v === "object" ? miss(v, b[k], `${p}${k}.`) : []));
const bad = miss(en, es);
if (bad.length) { console.error("Faltan textos en español:\n" + bad.join("\n")); process.exit(1); }

// La base de producción vive en Oregon (us-west-2) y la de beta en Virginia (us-east-1). vercel.json de beta pide iad1 (Virginia).
// Si esa línea llega a producción, cada consulta cruzaría el país (~70 ms más cada una). Aquí se detiene la subida.
const regions = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")).regions ?? [];
if (process.env.VERCEL_ENV === "production" && regions.length && !regions.includes("pdx1")) {
  console.error("Producción debe correr en pdx1 (Oregon), junto a su base. Quita \"regions\" de vercel.json o pon pdx1."); process.exit(1);
}

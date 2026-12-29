import { fmtDate } from "@/lib/seo";
import type { LocalScan } from "@/lib/seo-data";
import type { Lang } from "@/lib/seo-portal";
import { ExamData, ExamFull, Find, PARTS, PartKey, STAGES, StageDay, Target, after, scoresOf, sortFinds } from "@/lib/seo-exam";
import { Points, mapDay, rankOf, topPct } from "@/lib/seo-pdf";
import { BAND, Block, CHECK, FontFiles, INK, L0, PLUS, SeoBrand, SeoStyle, on, sheetKit, tint } from "@/lib/seo-pdf-draw";

// =====================================================================
// Paso M.5f3 · La auditoría en PDF, para mandársela al cliente (o enseñársela a uno nuevo). Mismo diseño que el reporte del mes.
//  - La auditoría se escribe en un solo idioma. Si el PDF va en el otro, salen los números, el mapa y las tareas (vienen en los dos) y no las frases.
//  - "Cómo se arregla" viene apagado: es el trabajo de la agencia. Se prende si se quiere enseñar.
//  - Las metas nunca se prometen.
// =====================================================================
export const EXAM_PARTS = ["score", "words", "map", "vs", "good", "finds", "fix", "plan", "ask"] as const;
export type ExamPart = (typeof EXAM_PARTS)[number];
export type ExamPdfOpts = { off?: ExamPart[]; fix?: boolean; skip?: string[]; note?: Partial<Record<Lang, string>>; lang?: Lang; tpl?: string; c1?: string; c2?: string };

const ES = {
  kind: "Auditoría de SEO local", file: "auditoria-seo", title: "Así está tu negocio en Google", auto: (n: number, g: number) => `Tu negocio sacó ${n} de 100. Con lo que sigue en este plan, la meta es llegar a ${g}.`,
  of: "de 100", goal: (n: number) => `Meta a 30 días: ${n}`, was: (n: number, d: string) => `Antes: ${n} (${d})`, sixT: "Las 6 calificaciones", part: { map: "Se ve en el mapa", gbp: "Ficha completa", reviews: "Reseñas", activity: "Actividad", web: "Página web", trust: "Confianza" } as Record<PartKey, string>, none: "Sin verificar",
  wordsT: "Las palabras que queremos ganar", wordsS: "Lugar promedio en el mapa de tu zona: mientras más cerca de 1, mejor", best: (n: number) => `mejor punto: ${n}`, noScan: "sin medir",
  mapT: (k: string) => `Dónde apareces en el mapa: «${k}»`, mapS: (d: string, r: string) => `Cada círculo es un punto de tu zona y el lugar en que sales ahí · ${d}${r}`, out: (n: string) => ` · ${n} a la redonda`, seen: "del mapa donde sales entre los primeros 20", top: "del mapa en los 3 primeros", bands: ["1 a 3", "4 a 10", "11 a 20", "Más de 20"],
  vsT: "Tú contra los 3 primeros del mapa", vsS: "Promedio de los 3 negocios que salen arriba", you: "Tú", them: "Los 3 primeros", vs: { reviews: "Reseñas", rating: "Estrellas", categories: "Categorías", photos: "Fotos", posts: "Publicaciones al mes", pages: "Páginas de servicio y ciudad" },
  goodT: "Lo que ya está bien", goodS: "Esto no se toca", findsT: "Lo que encontramos", findsS: (a: number, b: number) => [a && `${a} ${a === 1 ? "cosa" : "cosas"} que te ${a === 1 ? "frena" : "frenan"}`, b && `${b} para mejorar`].filter(Boolean).join(" y "), bad: "Te frena", warn: "Por mejorar", now: "Hoy", put: "Qué se pone",
  planT: "El plan de 30 días", planS: "Primero lo que da resultado más rápido. Las metas son lo que buscamos, no una promesa: Google decide los lugares.", day: "día", stage: { 3: "Lo que se arregla en minutos", 10: "Lo que frena las llamadas", 15: "Lo que da más alcance", 30: "Medir y ajustar" } as Record<StageDay, string>, more: (n: number) => `y ${n} más`,
  askT: "Lo que necesitamos que nos confirmes", note: (d: string) => `Revisado el ${d} en Google Maps, Google y tu página web. Las metas son lo que buscamos, no una promesa: Google decide los lugares.`,
  mail: { subj: "Tu auditoría de SEO local", hi: (n: string) => `Hola ${n}, aquí está la auditoría de tu negocio. Va adjunta en PDF.` },
};
export type ExamText = typeof ES;
const EN: ExamText = {
  kind: "Local SEO audit", file: "seo-audit", title: "How your business looks on Google", auto: (n, g) => `Your business scored ${n} out of 100. With the steps in this plan, the goal is to reach ${g}.`,
  of: "out of 100", goal: (n) => `30-day goal: ${n}`, was: (n, d) => `Before: ${n} (${d})`, sixT: "The 6 scores", part: { map: "Seen on the map", gbp: "Complete profile", reviews: "Reviews", activity: "Activity", web: "Website", trust: "Trust" }, none: "Not verified",
  wordsT: "The keywords we want to win", wordsS: "Average spot on the map in your area: the closer to 1, the better", best: (n) => `best spot: ${n}`, noScan: "not measured",
  mapT: (k) => `Where you show up on the map: “${k}”`, mapS: (d, r) => `Each circle is a point in your area and the spot where you show up there · ${d}${r}`, out: (n) => ` · ${n} around`, seen: "of the map where you're in the top 20", top: "of the map in the top 3", bands: ["1 to 3", "4 to 10", "11 to 20", "Over 20"],
  vsT: "You against the top 3 on the map", vsS: "Average of the 3 businesses at the top", you: "You", them: "The top 3", vs: { reviews: "Reviews", rating: "Stars", categories: "Categories", photos: "Photos", posts: "Posts per month", pages: "Service and city pages" },
  goodT: "What's already right", goodS: "We won't touch this", findsT: "What we found", findsS: (a, b) => [a && `${a} ${a === 1 ? "thing" : "things"} holding you back`, b && `${b} to improve`].filter(Boolean).join(" and "), bad: "Holding you back", warn: "To improve", now: "Today", put: "What to put",
  planT: "The 30-day plan", planS: "First, what brings results fastest. Goals are what we aim for, not a promise: Google decides the rankings.", day: "day", stage: { 3: "Fixed in minutes", 10: "What holds calls back", 15: "What gives you more reach", 30: "Measure and adjust" }, more: (n) => `and ${n} more`,
  askT: "What we need you to confirm", note: (d) => `Checked on ${d} on Google Maps, Google and your website. Goals are what we aim for, not a promise: Google decides the rankings.`,
  mail: { subj: "Your local SEO audit", hi: (n) => `Hi ${n}, here's the audit of your business. The PDF is attached.` },
};
export const examText = (l: Lang): ExamText => (l === "es" ? ES : EN);

// En qué idioma la escribió Claude: gana el que más palabras sueltas propias tenga
export const examLang = (d: ExamData): Lang => { const s = ` ${[d.head, d.sum, ...d.finds.map((f) => `${f.title} ${f.put}`)].join(" ").toLowerCase()} `, n = (r: RegExp) => s.match(r)?.length ?? 0; return n(/\b(the|and|with|of|your|is|are|to|for)\b/g) > n(/\b(el|la|los|las|que|con|una|del|para|por|en)\b/g) ? "en" : "es"; };

type Row = { id: string; bad: boolean; title: string; why: string; now: string; put: string };
export type ExamModel = {
  lang: Lang; same: boolean; client: string; day: string; title: string; auto: string; note: string; score: number; goal: number; was: { n: number; day: string } | null;
  six: { k: PartKey; n: number | null; goal: number | null; why: string }[]; words: Target[]; map: LocalScan | null; vs: ExamData["vs"]; good: string[]; finds: Row[]; fix: boolean;
  plan: { stage: StageDay; tasks: string[] }[]; ask: string[]; has: Record<ExamPart, boolean>;
};
// Cómo se llama un punto en el PDF. null = no está escrito en ese idioma
export const titleIn = (f: Find, lang: Lang, own: Lang) => (lang === own ? f.title : f.task[lang] ?? null);
export function examModel(x: ExamFull, scan: LocalScan | null, o: ExamPdfOpts, lang: Lang): ExamModel {
  const d = x.exam.data, own = examLang(d), same = own === lang, L = examText(lang), tag = lang === "es" ? "es-US" : "en-US", date = (s: string) => fmtDate(s, tag, { day: "numeric", month: "long", year: "numeric" }), skip = new Set(o.skip ?? []);
  const list = sortFinds(d.finds).filter((f) => !skip.has(f.id)), now = scoresOf(d), end = after(d, 30), old = [...x.past].reverse().find((p) => p.id !== x.exam.id && p.day < x.exam.day), say = d.client?.[lang];
  const finds = list.flatMap((f): Row[] => { const title = same || f.plain?.[lang] ? titleIn(f, lang, own) : null; return title ? // sin su frase, en el otro idioma repetiría el plan
    [{ id: f.id, bad: f.sev === "bad", title, why: f.plain?.[lang] ?? (same ? f.why ?? "" : ""), now: same ? f.now : "", put: same ? f.put : "" }] : []; });
  const plan = STAGES.map((stage) => ({ stage, tasks: list.filter((f) => f.stage === stage).flatMap((f) => f.task[lang] ?? (same ? f.title : [])) })).filter((s) => s.tasks.length);
  const seen = new Set<string>(), kept = (d.targets ?? []).flatMap((k) => k.good), good = same ? (kept.length ? kept : d.checks.filter((c) => c.state === "ok" && (c.group === "gbp" || c.group === "web" || c.group === "reviews")).map((c) => c.item)).filter((g) => { const k = g.toLowerCase(); return seen.has(k) ? false : seen.add(k); }).slice(0, 10) : [], ask = same ? d.ask : [];
  const auto = say || (same && d.sum) || L.auto(x.exam.score, x.exam.goal);
  return {
    lang, same, client: x.exam.client, day: date(x.exam.day), title: same ? d.head : L.title, auto, note: (o.note?.[lang] ?? auto).trim(), score: x.exam.score, goal: x.exam.goal, was: old ? { n: old.score, day: fmtDate(old.day, tag, { day: "numeric", month: "short" }) } : null,
    six: PARTS.map((k) => ({ k, n: now[k] ?? null, goal: end[k] ?? null, why: same ? d.scores[k]?.why ?? "" : "" })), words: (d.targets ?? []).map((k) => (same ? k : { ...k, say: "" })), map: scan, vs: d.vs, good, finds, fix: Boolean(o.fix && same), plan, ask,
    has: { score: true, words: Boolean(d.targets?.length), map: Boolean(scan), vs: d.vs.length > 0, good: good.length > 0, finds: finds.length > 0, fix: finds.length > 0 && same, plan: plan.length > 0, ask: ask.length > 0 },
  };
}

const GREEN = "#1f9d57", DEEP = "#157f3c", ORANGE = "#f08a24", RED = "#c92f2f", BLUE = "#2f6fe0", GRAY = "#55606e", TEXT = "#3c4657", MINT = "#dcf2e5", W0 = 704, R0 = 760;
const tone = (n: number) => (n >= 70 ? GREEN : n >= 50 ? ORANGE : RED);

export async function buildExamPdf(m: ExamModel, points: Points | null, style: SeoStyle, brand: SeoBrand, files: FontFiles, off: ExamPart[] = []): Promise<Uint8Array> {
  const T = examText(m.lang), kit = await sheetKit({ lang: m.lang, kind: T.kind, client: m.client, when: m.day }, style, brand, files), use = (p: ExamPart) => m.has[p] && !off.includes(p);
  const { main, put, wrap, fit, lines, box, dot, ring, head, HEAD, legend, grid, cols, wide } = kit;
  const title = (): Block => { const t = wrap(m.title, 26, kit.corner && !kit.mosaic ? 560 : W0, "Bold"), s = wrap(m.note, 14, W0); return { h: t.length * 33 + 6 + s.length * 22, draw: (y) => { lines(t, L0, y, 26, 33, "Bold"); lines(s, L0, y + t.length * 33 + 6, 14, 22, "Regular", TEXT); } }; };
  // La nota grande con su meta, y las 6 al lado
  const score = (): Block => { const why = m.six.map((s) => wrap(s.n === null ? T.none : s.why, 11, 158)), rowH = [0, 1, 2].map((r) => Math.max(66, 24 + Math.max(why[r * 2].length, why[r * 2 + 1].length) * 15)), h = rowH.reduce((a, b) => a + b, 0) + 8;
    return { h, draw: (y) => {
      const cx = L0 + 84, cy = y + h / 2 - 16, c = tone(m.score); ring(cx, cy, 66, 14, m.goal / 100, tint(c, 0.62), tint(c, 0.86)); ring(cx, cy, 66, 14, m.score / 100, c, "none");
      put(String(m.score), cx, cy + 11, 42, "Bold", INK, "m"); put(T.of, cx, cy + 30, 12, "Medium", GRAY, "m"); put(T.goal(m.goal), cx, cy + 97, 13, "Bold", INK, "m"); if (m.was) put(T.was(m.was.n, m.was.day), cx, cy + 115, 12, "Regular", GRAY, "m");
      let yy = y + 4; [0, 1, 2].forEach((r) => { [0, 1].forEach((k) => { const i = r * 2 + k, s = m.six[i], x = L0 + 212 + k * 250, my = yy + rowH[r] / 2, t = s.n === null ? "#9aa6b5" : tone(s.n), th = 17 + why[i].length * 15;
        if (s.n !== null && s.goal !== null) ring(x + 26, my, 22, 6, s.goal / 100, tint(t, 0.62), tint(t, 0.86)); ring(x + 26, my, 22, 6, (s.n ?? 0) / 100, t, s.n === null ? "#eef1f4" : "none");
        put(s.n === null ? "–" : String(s.n), x + 26, my + 5, 14.5, "Bold", INK, "m"); put(T.part[s.k], x + 60, my - th / 2 + 13, 13, "Bold"); lines(why[i], x + 60, my - th / 2 + 18, 11, 15, "Regular", GRAY); }); yy += rowH[r]; });
    } }; };
  const words = (): Block => { const say = m.words.map((w) => wrap(w.say, 12.5, W0 - 74)), hs = say.map((s) => Math.max(56, 26 + s.length * 18)), top = HEAD + 12;
    return { h: top + hs.reduce((a, b) => a + b, 0) + (hs.length - 1) * 10, draw: (y) => { head(y, T.wordsT, T.wordsS); let yy = y + top; m.words.forEach((w, i) => {
      const c = w.rank === null ? "#9aa6b5" : BAND[rankOf(Math.round(w.rank))], cy = yy + 27; dot(L0 + 26, cy, 25, c); const t = w.rank === null ? "–" : String(w.rank); put(t, L0 + 26, cy + 5.4, fit(t, 15.5, 42, "Bold", 9), "Bold", on(c), "m");
      const z = fit(w.k, 14.5, 440, "Bold", 9), sub = w.rank === null ? T.noScan : w.best !== undefined ? T.best(w.best) : ""; put(w.k, L0 + 66, yy + (say[i].length ? 17 : 32), z, "Bold"); if (sub) put(sub, L0 + 66 + wide(w.k, z, "Bold") + 10, yy + (say[i].length ? 17 : 32), 12, "Regular", GRAY);
      lines(say[i], L0 + 66, yy + 24, 12.5, 18, "Regular", TEXT); yy += hs[i] + 10; }); } }; };
  const map = (size: number): Block | null => { const s = m.map; if (!s || !points?.length) return null; const pct = [Math.round((points.filter((p) => rankOf(p[2]) < 3).length / points.length) * 100), topPct(points)];
    return { h: HEAD + 14 + size + 14 + 18, draw: (y) => { head(y, T.mapT(s.k), T.mapS(mapDay(s, m.lang), s.radius ? T.out(`${Number(s.radius)} ${s.unit === "km" ? "km" : m.lang === "es" ? "millas" : "miles"}`) : "")); const gy = y + HEAD + 14; grid(points, L0, gy, size);
      [[pct[0], BLUE, T.seen], [pct[1], DEEP, T.top]].forEach(([n, c, t], i) => { const cx = L0 + size + 40 + (W0 - size - 40) * (i ? 0.77 : 0.25), cy = gy + size / 2 - 24; ring(cx, cy, 50, 12, (n as number) / 100, c as string, i ? MINT : tint(BLUE, 0.85)); put(`${n}%`, cx, cy + 8.5, 24, "Bold", INK, "m"); lines(wrap(t as string, 12.5, 150, "SemiBold"), cx, cy + 66, 12.5, 18, "SemiBold", INK, "m"); });
      legend(gy + size + 14, T.bands.map((t, i) => [BAND[i], t])); } }; };
  const vs = (): Block => { const rows = Math.ceil(m.vs.length / 2); return { h: HEAD + 14 + 18 + 10 + rows * 66 - 8, draw: (y) => { head(y, T.vsT, T.vsS); legend(y + HEAD + 14, [[main, T.you], ["#a9b5be", T.them]]);
    m.vs.forEach((v, i) => { const x = L0 + (i % 2) * 366, yy = y + HEAD + 42 + Math.floor(i / 2) * 66, top = Math.max(v.us, v.top, 0.01); put(T.vs[v.k], x, yy + 13, 13, "Bold"); ([[v.us, main], [v.top, "#a9b5be"]] as const).forEach(([n, c], j) => { const w = Math.max(4, (n / top) * 262); box(x, yy + 22 + j * 17, w, 11, c); put(n.toLocaleString("en-US"), x + w + 8, yy + 31.5 + j * 17, 12, "SemiBold"); }); }); } }; };
  const good = (): Block => { const half = Math.ceil(m.good.length / 2), c = cols(m.good.length > 3 ? [{ t: "", c: GREEN, d: CHECK, list: m.good.slice(0, half) }, { t: "", c: GREEN, d: CHECK, list: m.good.slice(half) }] : [{ t: "", c: GREEN, d: CHECK, list: m.good }]); return { h: HEAD - 20 + c.h, draw: (y) => { head(y, T.goodT, T.goodS); c.draw(y + HEAD - 20); } }; };
  // Un punto por bloque: así la lista pasa de una hoja a otra sin partir ninguno. El primero va siempre con su título
  const finds = (): Block[] => { const a = m.finds.filter((f) => f.bad).length, all = m.finds.map((f, i): Block => {
    const t = wrap(f.title, 13.5, W0 - 150, "Bold"), why = wrap(f.why, 12.5, W0 - 40), detail = m.fix && use("fix") ? ([[T.now, f.now], [T.put, f.put]] as const).filter(([, v]) => v).map(([k, v]) => ({ k, l: wrap(v, 12, W0 - 122) })) : [], h = Math.max(26, t.length * 20 + 3) + why.length * 18 + detail.reduce((n, d) => n + 4 + d.l.length * 17, 0) + 3;
    return { h, draw: (y) => { const c = f.bad ? RED : ORANGE, tag = f.bad ? T.bad : T.warn; dot(L0 + 12, y + 12, 12, c); put(String(i + 1), L0 + 12, y + 16.2, 12, "Bold", "#ffffff", "m"); lines(t, L0 + 36, y + 2, 13.5, 20, "Bold"); put(tag, R0, y + 16, 11.5, "SemiBold", f.bad ? RED : "#a85408", "r");
      let yy = y + t.length * 20 + 3; yy += lines(why, L0 + 36, yy, 12.5, 18, "Regular", TEXT); detail.forEach((d) => { yy += 4; put(d.k, L0 + 36, yy + 12.6, 12, "SemiBold", GRAY); yy += lines(d.l, L0 + 118, yy, 12, 17); }); } }; });
    const [one, ...rest] = all; return [{ h: HEAD + 12 + one.h, draw: (y) => { head(y, T.findsT, T.findsS(a, m.finds.length - a)); one.draw(y + HEAD + 12); } }, ...rest]; };
  const plan = (max: number): Block[] => { const COL: Record<StageDay, string> = { 3: main, 10: BLUE, 15: "#6d3fc0", 30: GREEN }, all = m.plan.map((s): Block => {
    const more = Math.max(0, s.tasks.length - max), t = s.tasks.slice(0, max).map((x) => wrap(x, 13, W0 - 130)), body = 24 + t.reduce((n, l) => n + l.length * 19 + 3, 0) + (more ? 19 : 0), h = Math.max(84, body);
    return { h, draw: (y) => { const cy = y + 40; ring(L0 + 40, cy, 34, 8, s.stage / 30, COL[s.stage], "#e8ecf0"); put(T.day, L0 + 40, cy - 4, 11, "Medium", GRAY, "m"); put(String(s.stage), L0 + 40, cy + 14, 18, "Bold", INK, "m");
      let yy = y + (h - body) / 2; put(T.stage[s.stage], L0 + 100, yy + 15, 14, "Bold"); yy += 24; t.forEach((l) => { dot(L0 + 104, yy + 9.5, 2.6, COL[s.stage]); yy += lines(l, L0 + 116, yy, 13, 19) + 3; }); if (more) put(T.more(more), L0 + 116, yy + 14, 12.5, "Regular", GRAY); } }; });
    const [one, ...rest] = all; return [{ h: HEAD + 12 + one.h, draw: (y) => { head(y, T.planT, T.planS); one.draw(y + HEAD + 12); } }, ...rest]; };
  const ask = (): Block => cols([{ t: T.askT, c: BLUE, d: PLUS, list: m.ask }]);
  const note = (): Block => { const l = wrap(T.note(m.day), 12, W0); return { h: l.length * 18, draw: (y) => { lines(l, L0, y, 12, 18, "Regular", GRAY); } }; };

  const ok = (l: (Block | null | false)[]) => l.filter((b): b is Block => Boolean(b)), first = (size: number) => ok([title(), use("score") && score(), use("words") && words(), use("map") && map(size)]);
  // El mapa se achica para que quepa en la primera hoja; si ni así cabe, pasa completo a la segunda
  let one = first(250); for (let s = 246; s >= 178 && kit.tall(one) > 985 - kit.footUp - kit.start; s -= 4) one = first(s); if (kit.tall(one) > 985 - kit.footUp - kit.start) one = first(250);
  // De la segunda hoja en adelante todo corre seguido, sin hojas a medias. Entre una parte y otra va más aire
  const air = (l: Block[]): Block[] => l.map((b, i) => (i ? b : { h: b.h + 12, draw: (y) => b.draw(y + 12) }));
  return kit.finish([[...one, ...(use("vs") ? [vs()] : []), ...(use("good") ? air([good()]) : []), ...(use("finds") ? air(finds()) : []), ...(use("plan") ? air(plan(9)) : []), ...(use("ask") ? air([ask()]) : []), ...(use("plan") ? [] : air([note()]))]]);
}

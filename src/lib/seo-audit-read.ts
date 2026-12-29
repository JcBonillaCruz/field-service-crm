import { lookup as dnsLookup } from "dns";
import http from "http";
import https from "https";
import { BlockList, isIP } from "net";
import { createBrotliDecompress, createGunzip, createInflate } from "zlib";
import { HTMLElement, Node, NodeType, TextNode, parse } from "node-html-parser";
import { PageRead, Zone, bare, isPage, keyOf } from "@/lib/seo-audit";

// =====================================================================
// Paso M.5d4 · Solo servidor: leer una página ajena sin riesgo, y sacar de ella lo que importa.
//  - Solo http/https, puerto normal y direcciones públicas de internet. La dirección se comprueba en el momento de conectar
//    (no antes), así un dominio no puede apuntar a la red interna. Las redirecciones pasan por la misma puerta, una por una.
//  - Con tope de tiempo y de tamaño. No ejecuta nada de la página.
// =====================================================================
export const AGENT = "Mozilla/5.0 (compatible; BrightProBot/1.0; +https://app.brightproapp.com)";
const inside = new BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) inside.addSubnet(a, n, "ipv4");
const world6 = new BlockList(); world6.addSubnet("2000::", 3, "ipv6");
for (const [a, n] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) inside.addSubnet(a, n, "ipv6");
export const isPublic = (ip: string) => { const v = isIP(ip); return v === 4 ? !inside.check(ip, "ipv4") : v === 6 ? world6.check(ip, "ipv6") && !inside.check(ip, "ipv6") : false; };
type Cb = (e: Error | null, a?: unknown, f?: number) => void;
const safeLookup = (host: string, o: { all?: boolean }, cb: Cb) => dnsLookup(host, { all: true }, (e, l) => {
  if (e) return cb(e);
  if (!l.length || l.some((x) => !isPublic(x.address))) return cb(new Error("PRIVATE"));
  if (o.all) cb(null, l); else cb(null, l[0].address, l[0].family);
});

export type Got = { url: string; st: number; type: string; body: string; robots: string; hops: number; cut: boolean };
export type Get = (url: string, o?: { ms?: number; max?: number; head?: boolean; host?: string }) => Promise<Got>;
// host = de qué sitio no se puede salir (con o sin www). Si lo mandan a otro, se devuelve hasta ahí con su estado 3xx.
export const get: Get = async (start, { ms = 12000, max = 3_000_000, head = false, host } = {}) => {
  const end = Date.now() + ms; let url = start;
  for (let hops = 0; ; hops++) {
    const r = await once(url, end - Date.now(), max, head);
    if (r.st >= 300 && r.st < 400 && r.next) {
      let to: URL; try { to = new URL(r.next, url); } catch { return { ...r, url, hops }; }
      if (host && bare(to.hostname) !== bare(host)) return { ...r, url: to.href, hops: hops + 1 };
      if (hops >= 5) throw new Error("LOOP");
      url = to.href; continue;
    }
    return { ...r, url, hops };
  }
};
function once(url: string, ms: number, max: number, head: boolean): Promise<Omit<Got, "url" | "hops"> & { next?: string }> {
  return new Promise((ok, no) => {
    let u: URL; try { u = new URL(url); } catch { return no(new Error("BAD_URL")); }
    if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password || isIP(u.hostname.replace(/^\[|\]$/g, "")) || !u.hostname.includes(".") || ms < 200) return no(new Error(ms < 200 ? "TIMEOUT" : "BAD_URL"));
    let done = false; const stop = (e: Error) => { if (done) return; done = true; clearTimeout(clock); req.destroy(); no(e); };
    const req = (u.protocol === "https:" ? https : http).request(u, { method: "GET", lookup: safeLookup as never, headers: { "User-Agent": AGENT, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5", "Accept-Encoding": "gzip, br, deflate", "Accept-Language": "en-US,en;q=0.9,es;q=0.8" } }, (res) => {
      const st = res.statusCode ?? 0, one = (x: string | string[] | undefined) => (Array.isArray(x) ? x.join(", ") : x ?? ""), base = { st, type: one(res.headers["content-type"]).toLowerCase(), robots: one(res.headers["x-robots-tag"]).toLowerCase(), next: res.headers.location };
      const finish = (body: string, cut: boolean) => { if (done) return; done = true; clearTimeout(clock); req.destroy(); ok({ ...base, body, cut }); };
      if (head || (st >= 300 && st < 400)) return finish("", false);
      const enc = one(res.headers["content-encoding"]).toLowerCase(), z = enc.includes("br") ? createBrotliDecompress() : enc.includes("gzip") ? createGunzip() : enc.includes("deflate") ? createInflate() : null, src = z ? res.pipe(z) : res;
      const l: Buffer[] = []; let n = 0;
      const text = () => { const b = Buffer.concat(l), cs = /charset=["']?([\w-]+)/.exec(base.type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(b.subarray(0, 2048).toString("latin1"))?.[1] ?? "utf-8"; try { return new TextDecoder(cs).decode(b); } catch { return b.toString("utf8"); } };
      src.on("data", (c: Buffer) => { n += c.length; l.push(c); if (n > max) finish(text(), true); });
      src.on("end", () => finish(text(), false)); src.on("error", stop); res.on("error", stop);
      res.on("aborted", () => stop(new Error("CUT")));
    });
    const clock = setTimeout(() => stop(new Error("TIMEOUT")), ms);
    req.on("error", stop); req.end();
  });
}

// ---------- Faltas de ortografía seguras: solo palabras que nunca están bien escritas así ----------
const WRONG: [RegExp, string][] = ([
  ["ap+oin?ment|apointment|appoinment|appointmet|appointement", "appointment"], ["recieve", "receive"], ["proffes+ional|profes+sional|profesional(?= (?:clean|service|team|work|hvac|house|and|care|install|repair))", "professional"], ["residental", "residential"], ["comercial(?= (?:clean|service|hvac|roof|and|propert|build))|commerical", "commercial"],
  ["maintainance|maintenence|maintanance|maintenace", "maintenance"], ["guarentee|garantee|guarante(?!e)", "guarantee"], ["sche?dual|shedule|schedul(?!e|i)", "schedule"], ["experi[ae]nc(?!e|i)|experiance", "experience"], ["excelent(?= (?:service|work|clean|job|result))|excellant", "excellent"], ["bussiness|busines(?!s)|buisness", "business"], ["custumer|costumer(?= (?:service|review|support|satisf))", "customer"],
  ["servic(?!e|i|o|u)|sevice|serivce|servcie", "service"], ["availab(?!l|i)|avaliable|availible", "available"], ["seperate", "separate"], ["definately", "definitely"], ["accomodate", "accommodate"], ["garanteed|guarenteed|guaranted", "guaranteed"], ["enviroment", "environment"], ["efficent|eficient(?= (?:service|clean|hvac|and|system))", "efficient"], ["quailty|qualty|qulity", "quality"], ["equiptment|equipement", "equipment"], ["condtioning|conditionning|condicioning|conditoning", "conditioning"], ["heatting", "heating"], ["repiar|repare(?= (?:service|and))", "repair"], ["instalation(?! de)|instalattion|installaton", "installation"], ["emergancy|emergengy|emergecy", "emergency"], ["restauration(?= (?:service|company))|restoraton", "restoration"], ["satifaction|satisfation|satisfacton", "satisfaction"], ["testimonals|testimoni?ales(?= from)", "testimonials"], ["addres(?!s)|adress", "address"], ["resturant", "restaurant"], ["kitchin", "kitchen"], ["bathrom|bathoom", "bathroom"], ["vaccum|vacum(?!n)", "vacuum"], ["neighbourhod|neigborhood", "neighborhood"], ["licens(?!e|i|u)ed", "licensed"], ["insurred", "insured"], ["estimat(?!e|i|o)", "estimate"], ["contac us", "contact us"], ["lear more|learn mor(?!e)", "learn more"], ["move[ -]int|moving[ -]int", "move in"],
  ["limpiesa", "limpieza"], ["servisio", "servicio"], ["profecional", "profesional"], ["resivir", "recibir"], ["desición", "decisión"], ["conección", "conexión"], ["atravez de", "a través de"], ["nescesit\\w+", "necesita"], ["cotisaci[oó]n", "cotización"],
] as [string, string][]).map(([a, b]) => [new RegExp(`(?<![\\p{L}\\d@./_-])(?:${a})(?![\\p{L}\\d@_-]|\\.\\p{L})`, "giu"), b]);
const CAP = new RegExp("^\\p{Lu}", "u"), FIRST = new RegExp("(^|\\s)\\p{L}", "gu"), WORD = new RegExp("[\\p{L}\\d][\\p{L}\\d'’.-]*", "gu");
export function typosIn(text: string): [string, string][] {
  const out = new Map<string, [string, string]>();
  for (const [r, right] of WRONG) for (const m of Array.from(text.matchAll(r))) { const a = m[0].replace(/\s+/g, " "), k = a.toLowerCase(); if (k !== right && !out.has(k) && out.size < 10) out.set(k, [a, CAP.test(a) ? right.replace(FIRST, (x) => x.toUpperCase()) : right]); }
  return Array.from(out.values());
}

// ---------- De una página, lo que importa ----------
const clean = (s: string, n: number) => s.replace(/[\s\u00a0\u200b]+/g, " ").trim().slice(0, n);
const SILENT = new Set(["script", "style", "noscript", "template", "svg", "iframe", "select", "canvas"]), BLOCK = /^(a|p|div|li|ul|ol|h[1-6]|section|article|td|th|tr|br|header|footer|nav|main|summary|details|figure|figcaption|blockquote|button|dt|dd|label|form)$/;
const fileOf = (s: string) => { try { return decodeURIComponent(new URL(s, "https://x.y").pathname.split("/").pop() ?? ""); } catch { return s.split("/").pop() ?? ""; } };
const stem = (f: string) => f.replace(/\.\w{2,5}$/, "").replace(/-\d+x\d+$/, "").toLowerCase();
// Texto de foto que en realidad es el nombre de un archivo: "relajate2", "IMG_2041", "jeni-clean-logoo"
const fileName = (alt: string, f: string) => { const a = alt.trim(); return a.length > 2 && (/\.(jpe?g|png|webp|gif|avif)$/i.test(a) || /^(img|dsc|image|photo|foto|screenshot|captura|untitled|whatsapp image|pxl)[-_ ]?\d+/i.test(a) || (!/\s/.test(a) && (/[-_].*[-_]|\d/.test(a)) && stem(f).includes(a.toLowerCase()))); };
const hidden = (s: string) => s.toLowerCase().split(",").some((x) => /^\s*(noindex|none)\s*$/.test(x));
export function readPage(html: string, url: string, st: number, headRobots = ""): PageRead {
  const root = parse(html, { comment: false, blockTextElements: { script: true, noscript: false, style: false, pre: true } }), base = new URL(url), host = bare(base.hostname), attr = (e: HTMLElement | null, a: string) => clean(e?.getAttribute(a) ?? "", 1200);
  const meta = (n: string) => root.querySelectorAll("meta").filter((m) => (m.getAttribute("name") ?? "").toLowerCase() === n).map((m) => attr(m, "content")).filter(Boolean);
  const head = root.querySelector("head"), title = head?.querySelector("title") ?? root.querySelectorAll("title").find((x) => !x.closest("svg")) ?? null, out: PageRead = { u: url, st, t: clean(title?.text ?? "", 300), d: meta("description")[0]?.slice(0, 400) ?? "", h1: [], w: 0, faq: 0, canon: null, noindex: hidden([...meta("robots"), ...meta("googlebot")].join(",")) || hidden(headRobots.replace(/\b(googlebot|\*)\s*:/g, ",")), post: false, js: false, lang: (root.querySelector("html")?.getAttribute("lang") ?? "en").toLowerCase(), links: [], bad: [], imgs: 0, noalt: [], badalt: [], tel: [], ld: [], typos: [] };
  const can = attr(root.querySelectorAll("link").find((l) => (l.getAttribute("rel") ?? "").toLowerCase() === "canonical") ?? null, "href"); if (can) { try { const c = new URL(can, url); if (bare(c.hostname) === host) out.canon = c.href.slice(0, 600); else out.away = c.hostname; } catch { /* mal escrita */ } }
  // Los datos schema: qué tipos trae, y cuántas preguntas
  const asked = new Set<string>(); let scripts = 0, formal = false;
  const walkLd = (x: unknown, deep = 0): void => { if (deep > 8 || !x || typeof x !== "object") return; if (Array.isArray(x)) return x.slice(0, 200).forEach((y) => walkLd(y, deep + 1)); const o = x as Record<string, unknown>; for (const t of [o["@type"]].flat()) if (typeof t === "string" && out.ld.length < 60) { out.ld.push(t.replace(/^.*[/:]/, "")); if (/Question$/.test(t) && typeof o.name === "string") { formal = true; asked.add(clean(o.name, 200).toLowerCase()); } } for (const v of Object.values(o)) walkLd(v, deep + 1); };
  for (const s of root.querySelectorAll("script")) { scripts++; if (/ld\+json/i.test(s.getAttribute("type") ?? "")) { try { walkLd(JSON.parse(s.rawText.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, ""))); } catch { /* schema roto */ } } }
  out.ld = Array.from(new Set(out.ld));
  const og = root.querySelectorAll("meta").find((m) => m.getAttribute("property") === "og:type"); out.post = out.ld.some((x) => /^(Blog|News)?(Posting|Article)$|Article$/.test(x)) && attr(og ?? null, "content") === "article" && out.ld.some((x) => /BlogPosting|NewsArticle/.test(x));

  // Una sola pasada: texto del contenido (sin menú ni pie), enlaces con su lugar, fotos y encabezados
  const body: string[] = [], every: string[] = [], links = new Map<string, [string, Zone, string]>();
  const zoneOf = (e: HTMLElement, z: Zone, inMain: boolean): Zone => {
    const tag = e.rawTagName?.toLowerCase(), c = `${e.getAttribute("class") ?? ""} ${e.id ?? ""} ${e.getAttribute("role") ?? ""}`.toLowerCase();
    if (z !== "main") return z;
    if ((tag === "footer" && !inMain) || /elementor-location-footer|(^|\s)(site-footer|colophon|contentinfo|footer|main-footer|page-footer)(\s|$)/.test(c)) return "footer";
    if ((tag === "header" && !inMain) || tag === "nav" || /elementor-location-header|(^|\s)(site-header|masthead|navbar|main-navigation|navigation|offcanvas|off-canvas|mobile-menu|main-header|page-header-nav)(\s|$)/.test(c)) return "nav";
    return "main";
  };
  const textOf = (e: HTMLElement) => clean(e.text, 200);
  const walk = (n: Node, z: Zone, inMain: boolean): void => {
    if (n.nodeType === NodeType.TEXT_NODE) { const x = (n as TextNode).text; every.push(x); if (z === "main") body.push(x); return; }
    if (n.nodeType !== NodeType.ELEMENT_NODE) return;
    const e = n as HTMLElement, tag = (e.rawTagName ?? "").toLowerCase(); if (SILENT.has(tag) || tag === "head") return;
    const here = zoneOf(e, z, inMain), m = inMain || tag === "main" || tag === "article";
    if (BLOCK.test(tag)) { every.push(" \n "); if (here === "main") body.push(" \n "); }
    if (tag === "h1") { const x = textOf(e); if (x && out.h1.length < 12) out.h1.push(x); }
    if (here === "main" && (/^h[2-6]$|^summary$|^button$|^dt$/.test(tag) || /accordion|toggle|tab-title|faq/i.test(e.getAttribute("class") ?? ""))) { const x = textOf(e); if (x.endsWith("?") && x.length > 8 && x.length < 200 && !/\?.*\?/.test(x)) asked.add(x.toLowerCase()); }
    if (tag === "img") image(e, here);
    if (tag === "a") link(e, here);
    for (const c of e.childNodes) walk(c, here, m);
    if (BLOCK.test(tag)) { every.push(" \n "); if (here === "main") body.push(" \n "); }
  };
  const image = (e: HTMLElement, z: Zone) => {
    const src = [e.getAttribute("data-src"), e.getAttribute("data-lazy-src"), e.getAttribute("src")].find((x) => x && !x.startsWith("data:")) ?? "", w = Number(e.getAttribute("width") ?? 0), h = Number(e.getAttribute("height") ?? 0);
    if (!src || /\.svg(\?|$)/i.test(src) || (w && w < 40) || (h && h < 40) || w === 1) return; out.imgs++;
    const alt = e.getAttribute("alt"), f = fileOf(src).slice(0, 120);
    if (!(alt ?? "").trim()) { if (z === "main" && e.getAttribute("role") !== "presentation" && e.getAttribute("aria-hidden") !== "true" && out.noalt.length < 40 && !out.noalt.includes(f)) out.noalt.push(f); }
    else if (fileName(alt!, f) && out.badalt.length < 12 && !out.badalt.some((x) => x[1] === f)) out.badalt.push([clean(alt!, 80), f]);
  };
  const link = (e: HTMLElement, z: Zone) => {
    const raw = e.getAttribute("href"); if (raw === undefined) return;
    const href = raw.trim(), text = clean(e.text, 60) || clean(e.getAttribute("aria-label") ?? "", 60), cls = e.getAttribute("class") ?? "";
    if (/^tel:/i.test(href)) { const t = decodeURIComponent(href.slice(4)).replace(/\D/g, ""); if (t.length >= 10 && !out.tel.includes(t) && out.tel.length < 10) out.tel.push(t); return; }
    const dead = /^about:blank/i.test(href) || /^https?:\/\/?#?$/i.test(href) || (/^#?$/.test(href) && /(^|\s|-)(btn|button)(\s|$|-)/i.test(cls) && Boolean(text) && !["aria-controls", "aria-expanded", "onclick", "aria-haspopup", "data-toggle", "data-bs-toggle", "data-target", "role"].some((a) => e.hasAttribute(a)));
    if (dead) { if (out.bad.length < 12 && !out.bad.some((b) => b[0] === text && b[1] === href)) out.bad.push([text, href || "(vacío)"]); return; }
    if (!href || /^(#|mailto:|sms:|javascript:|data:|whatsapp:|geo:)/i.test(href)) return;
    let u: URL; try { u = new URL(href, base); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || bare(u.hostname) !== host) return;
    const k = keyOf(u.href); if (!isPage(k)) return;
    const id = `${z}|${k}`; if (!links.has(id) && links.size < 220) links.set(id, [k, z, text]);
  };
  walk(root.querySelector("body") ?? root, "main", false);
  out.links = Array.from(links.values()); out.faq = formal || asked.size > 1 ? asked.size : 0; // una sola pregunta suelta es un letrero («¿Listo para empezar?»)
  const words = (l: string[]) => (l.join("").match(WORD) ?? []).length;
  out.w = words(body); out.typos = typosIn(`${out.t}\n${out.d}\n${every.join("")}`.replace(/[ \t\u00a0]+/g, " "));
  // Casi sin texto y con muchos programas: la página se arma en el navegador
  out.js = words(every) < 40 && scripts >= 2;
  return out;
}

// ---------- robots.txt y mapa del sitio ----------
export function readRobots(txt: string): { all: boolean; maps: string[]; blocked: (k: string) => boolean } {
  const groups: { who: string[]; rules: [boolean, string][] }[] = [], maps: string[] = []; let open = false;
  for (const line of txt.split(/\r?\n/).slice(0, 3000)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(#.*)?$/i.exec(line); if (!m) continue; const k = m[1].toLowerCase(), v = m[2];
    if (k === "sitemap") { if (maps.length < 10) maps.push(v); continue; }
    if (k === "user-agent") { if (!open) groups.push({ who: [], rules: [] }); open = true; groups[groups.length - 1].who.push(v.toLowerCase()); continue; }
    if ((k === "allow" || k === "disallow") && groups.length) { open = false; if (v) groups[groups.length - 1].rules.push([k === "allow", v.slice(0, 300)]); else groups[groups.length - 1].rules.push([true, "/"]); }
  }
  const of = (bot: string) => { const g = groups.filter((x) => x.who.includes(bot)); return (g.length ? g : groups.filter((x) => x.who.includes("*"))).flatMap((x) => x.rules).slice(0, 300); };
  // "*" y "$" sin expresiones regulares: así un robots.txt raro no puede trabar el servidor
  const fits = (r: string, p: string) => { const end = r.endsWith("$"), parts = (end ? r.slice(0, -1) : r).split("*"); let i = 0; for (let n = 0; n < parts.length; n++) { const at = n === 0 ? (p.startsWith(parts[0]) ? 0 : -1) : p.indexOf(parts[n], i); if (at < 0) return false; i = at + parts[n].length; } return !end || i === p.length || (parts.length > 1 && p.endsWith(parts[parts.length - 1])); };
  const test = (rules: [boolean, string][], p: string) => { let best = -1, ok = true; for (const [allow, r] of rules) if (r.length >= best && fits(r, p) && (r.length > best || allow)) { best = r.length; ok = allow; } return !ok; };
  const mine = of("brightprobot"), google = of("googlebot"); return { all: test(google, "/") && test(google, "/x-any-page"), maps, blocked: (k) => test(mine, k) || test(mine, `${k}/`) };
}
const locs = (xml: string) => Array.from(xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi), (m) => m[1].replace(/&amp;/g, "&"));
// Devuelve la lista de direcciones. Un mapa puede ser una lista de mapas: se leen hasta 12.
export async function readSitemap(get: Get, origin: string, maps: string[], until: number): Promise<{ ok: boolean; unsure: boolean; other?: string; urls: { u: string; post: boolean }[] }> {
  const host = new URL(origin).hostname, tries = Array.from(new Set([...maps, `${origin}/sitemap_index.xml`, `${origin}/sitemap.xml`, `${origin}/wp-sitemap.xml`])).slice(0, 8), urls = new Map<string, boolean>(); let other = "", ok = false, unsure = false, left = 12;
  const same = (u: string) => { try { return bare(new URL(u).hostname) === bare(host); } catch { return false; } };
  const one = async (u: string, deep: number): Promise<boolean> => {
    if (!same(u)) return false; if (left-- <= 0 || Date.now() > until - 1000) { unsure = true; return false; }
    const r = await get(u, { ms: Math.min(15000, until - Date.now()), max: 4_000_000, host }).catch(() => null); if (!r || ![200, 301, 302, 307, 308, 404, 410].includes(r.st)) unsure = true; if (!r || r.st !== 200 || !/<(urlset|sitemapindex)[\s>]/i.test(r.body.slice(0, 5000))) return false;
    // Un mapa que solo trae direcciones de otro dominio (el temporal del hospedaje, casi siempre): Google no lo toma en cuenta
    const l = locs(r.body); if (l.length && !l.some(same)) { try { other = new URL(l[0]).hostname; } catch { /* mal escrita */ } return false; }
    if (/<sitemapindex[\s>]/i.test(r.body.slice(0, 5000))) { if (deep > 1) return true; for (const s of locs(r.body).filter((x) => !/(tag|author|category|product_cat|elementor|attachment|user)s?[-_]?.*sitemap|sitemap-(taxonomies|users)|taxonomies-|users-/i.test(x)).slice(0, 10)) await one(s, deep + 1); return true; }
    const post = /post[-_]?sitemap|posts-post-|blog/i.test(u); for (const x of locs(r.body).slice(0, 3000)) if (same(x) && isPage(keyOf(x)) && !urls.has(x)) urls.set(x, post); return true;
  };
  for (const u of tries) { if (await one(u, 0)) { ok = true; break; } if (other) break; }
  return { ok: ok && urls.size > 0, unsure: !(ok && urls.size > 0) && unsure, ...(!(ok && urls.size > 0) && other ? { other } : {}), urls: Array.from(urls, ([u, post]) => ({ u, post })) };
}

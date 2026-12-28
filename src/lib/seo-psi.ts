import type { Lighthouse } from "@/lib/seo-speed";

// Solo servidor: la llamada a PageSpeed de Google, la misma para «Escanear ahora» y para la ficha del cliente
export type PsiReply = { ok: true; l: Lighthouse } | { ok: false; status: number; text: string };
export async function askPsi(url: string, dev: "m" | "d", cats: readonly string[], ms: number, locale?: string): Promise<PsiReply> {
  const q = new URLSearchParams({ url, strategy: dev === "m" ? "mobile" : "desktop", key: process.env.PAGESPEED_API_KEY ?? "" }), stop = AbortSignal.timeout(ms);
  for (const c of cats) q.append("category", c); if (locale) q.set("locale", locale);
  const ask = (fields?: string) => fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}${fields ? `&fields=${encodeURIComponent(fields)}` : ""}`, { cache: "no-store", signal: stop });
  // Google rechaza (400) un filtro que nombre audits con guion: se piden todos. Si tampoco acepta este, se pide la respuesta completa.
  let r = await ask("lighthouseResult(categories,audits)");
  if (r.status === 400) r = await ask();
  if (!r.ok) { const text = (await r.text().catch(() => "")).replace(/key=[\w-]+/g, "key=…"); console.error("pagespeed:", r.status, text.slice(0, 200)); return { ok: false, status: r.status, text }; }
  return { ok: true, l: ((await r.json()) as { lighthouseResult?: Lighthouse }).lighthouseResult ?? {} };
}

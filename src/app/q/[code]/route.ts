import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { QrFields, QrKind, intlPhone, qrPayload, vcard, withScheme } from "@/lib/qr-codes";

// =====================================================================
// Paso QR.1 · Enlace corto de un QR dinámico: /q/<code>
//   Anota el escaneo (fecha, ciudad aproximada por IP, tipo de teléfono) y manda a la persona
//   a lo que esté guardado HOY en el sistema. Funciona aunque el código se haya borrado de la lista.
// =====================================================================
export const dynamic = "force-dynamic";

// Llaves PÚBLICAS (anon): solo pueden llamar qr_hit, igual que cualquier teléfono que escanea.
const PROD: [string, string] = ["https://nfarihzamkvpgqvsmfiv.supabase.co", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5mYXJpaHphbWt2cGdxdnNtZml2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIxODI4MzksImV4cCI6MjEwNzc1ODgzOX0.W1q9rgymwFR1rOU3qY-k4Vig5mjBmevVbw8WfoXQv0g"];
const BETA: [string, string] = ["https://klnzyjnnkioksslrbxnr.supabase.co", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtsbnp5am5ua2lva3NzbHJieG5yIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNTQ5MDQsImV4cCI6MjExMTgzMDkwNH0.Z-85H_RGIr-yqFF-imxYMYpOF50vAL3B3yJh4hB0Ztw"];
function DBS(): [string, string][] {
  const own: [string, string] = [process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!];
  const list = [PROD, BETA, own].filter((x) => x[0] && x[1]);
  return list.filter((x, i) => list.findIndex((y) => y[0] === x[0]) === i);
}

const html = (title: string, body: string, status = 200) => new NextResponse(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;background:#f4f6f8;color:#0b1f3a;display:flex;min-height:100vh;align-items:center;justify-content:center}
.c{background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px 24px;max-width:380px;width:calc(100% - 32px);text-align:center;box-shadow:0 10px 30px rgba(15,40,60,.08)}
h1{font-size:19px;margin:0 0 6px}p{color:#475569;font-size:15px;line-height:1.5;margin:6px 0;white-space:pre-wrap;word-break:break-word}
a.b{display:block;margin-top:16px;background:#0f766e;color:#fff;text-decoration:none;font-weight:600;border-radius:12px;padding:14px;font-size:16px}
.s{font-size:12px;color:#94a3b8;margin-top:18px}</style></head><body><div class="c">${body}</div></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const e = (s: string) => (s || "").replace(/[<>&"]/g, (m) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[m]!));

function device(ua: string) {
  const os = /iphone|ipad|ipod/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Other";
  const dev = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|iphone|android/i.test(ua) ? "phone" : "computer";
  const br = /edg\//i.test(ua) ? "Edge" : /crios|chrome/i.test(ua) ? "Chrome" : /fxios|firefox/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : /samsungbrowser/i.test(ua) ? "Samsung" : "Other";
  return { os, dev, br };
}
async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
const dec = (v: string | null) => { if (!v) return null; try { return decodeURIComponent(v); } catch { return v; } };
const num = (v: string | null) => (v && !isNaN(Number(v)) ? Number(v) : null);

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const code = (params.code || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
  const h = req.headers, ua = h.get("user-agent") || "";
  // Los programas que solo "miran" el enlace (vistas previas de mensajes) no cuentan como escaneo
  const bot = /bot|crawler|spider|preview|facebookexternalhit|whatsapp\/|slackbot|discord|telegram/i.test(ua);
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "";
  const { os, dev, br } = device(ua);
  const args = {
    p_code: code,
    p_city: bot ? null : dec(h.get("x-vercel-ip-city")), p_region: dec(h.get("x-vercel-ip-country-region")), p_country: h.get("x-vercel-ip-country"),
    p_lat: num(h.get("x-vercel-ip-latitude")), p_lng: num(h.get("x-vercel-ip-longitude")),
    p_device: bot ? "bot" : dev, p_os: os, p_browser: br, p_ip_hash: ip ? await sha(`${ip}|${ua}|${code}`) : null,
  };
  // Paso QR.2: un sticker impreso NUNCA se pierde. Se busca primero en producción y luego en beta
  // (y en la base propia de este servidor). Así un código hecho en beta sigue funcionando
  // aunque después se pase a producción con "Importar".
  let data: unknown = null;
  for (const [url, key] of DBS()) {
    try {
      const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const res = await db.rpc("qr_hit", args);
      if (!res.error && res.data) { data = res.data; break; }
    } catch { /* siguiente base */ }
  }
  const r = data as { kind: QrKind; content: QrFields; target: string; company: string | null } | null;
  if (!r) return html("QR code not found", `<h1>This QR code doesn't exist</h1><p>Este código QR no existe o ya no está disponible.</p>`, 404);
  const f = r.content || {}, co = e(r.company || "");
  const go = (to: string) => NextResponse.redirect(to, { status: 302, headers: { "cache-control": "no-store" } });

  switch (r.kind) {
    case "url": return go(withScheme(f.url) || "/");
    case "review": return go(withScheme(f.review) || "/");
    case "whatsapp": return go(qrPayload("whatsapp", f));
    case "phone": case "sms": case "email": {
      const ph = `+${intlPhone(f.phone)}`;
      const to = r.kind === "phone" ? `tel:${ph}` : r.kind === "sms" ? `sms:${ph}${f.msg ? `?&body=${encodeURIComponent(f.msg)}` : ""}` : qrPayload("email", f);
      const label = r.kind === "phone" ? `Call · Llamar ${e(f.phone || "")}` : r.kind === "sms" ? `Text · Mensaje ${e(f.phone || "")}` : `Email · Correo ${e(f.email || "")}`;
      return html(r.company || "Contact", `<h1>${co}</h1><a class="b" id="go" href="${e(to)}">${label}</a><script>setTimeout(function(){location.href=${JSON.stringify(to)}},250)</script>`);
    }
    case "vcard": {
      const name = `${f.first ?? ""} ${f.last ?? ""}`.trim() || f.org || r.company || "contact";
      return new NextResponse(vcard(f, r.company || ""), { headers: {
        "content-type": "text/vcard; charset=utf-8", "content-disposition": `inline; filename="${name.replace(/[^a-z0-9 _-]/gi, "").trim() || "contact"}.vcf"`, "cache-control": "no-store" } });
    }
    case "wifi": return html("Wi‑Fi", `<h1>Wi‑Fi</h1><p><b>${e(f.ssid || "")}</b></p><p>Password · Contraseña:<br><b>${e(f.pass || "")}</b></p>`);
    default: return html(r.company || "Note", `${co ? `<h1>${co}</h1>` : ""}<p>${e(f.text || "")}</p>`);
  }
}

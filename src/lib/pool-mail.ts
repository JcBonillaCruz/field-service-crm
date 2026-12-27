import { logoImg } from "@/lib/email-logo";
import type { Brand } from "@/lib/jobs-notify";
type Lang = "es" | "en";

// =====================================================================
// Paso M.3d · Correo al cliente después de una visita de alberca (solo servidor).
// Mismo estilo que los demás correos de BrightPro (barra verde-azulado, logo, pie). A prueba de Outlook: tablas e inline styles.
// No muestra precios ni cuánto costó: solo cómo quedó el agua, lo que se hizo, la foto y la próxima visita.
// =====================================================================
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ACCENT = "#0f766e";

export type MailReading = { label: string; value: string; num: number; lo: number; hi: number; state: -1 | 0 | 1 };

const T = {
  es: { subject: (n: string) => `Tu alberca quedó lista${n ? ` — ${n}` : ""}`, heading: "Tu alberca quedó lista",
    intro: (f: string) => `Hola${f ? ` ${f}` : ""}, pasamos hoy a dar servicio a tu alberca. Aquí te dejamos cómo quedó.`,
    water: "Cómo está tu agua", did: "Lo que hicimos", photoAlt: "Foto de tu alberca",
    ok: "Bien", low: "La subimos", high: "La bajamos", next: "Tu próxima visita", nextSub: "Si necesitas movernos, contáctanos.", sentWith: "Enviado con" },
  en: { subject: (n: string) => `Your pool is ready${n ? ` — ${n}` : ""}`, heading: "Your pool is ready",
    intro: (f: string) => `Hi${f ? ` ${f}` : ""}, we serviced your pool today. Here's how it looks.`,
    water: "How your water looks", did: "What we did", photoAlt: "Photo of your pool",
    ok: "Good", low: "We raised it", high: "We lowered it", next: "Your next visit", nextSub: "Need to reschedule? Just reach out.", sentWith: "Sent with" },
};

// Una tarjeta de lectura (celda de una tabla de 3 columnas)
function readingCell(r: MailReading, L: (typeof T)["es"]) {
  const ok = r.state === 0;
  const valColor = ok ? "#15803d" : "#be123c";
  const border = ok ? "#d4ead9" : "#f6d4d8";
  const icon = ok ? "✓" : r.state < 0 ? "↑" : "↓";
  const iconBg = ok ? "#15803d" : "#e8873a";
  const tag = ok ? L.ok : r.state < 0 ? L.low : L.high;
  const tagColor = ok ? "#15803d" : "#b45309";
  const pin = Math.max(8, Math.min(92, ((r.num - r.lo) / Math.max(0.001, r.hi - r.lo)) * 84 + 8));
  const track = ok ? "#e6f3ec" : "#fcefe2";
  // barrita: pista clara + punto donde cayó el valor
  const bar = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:7px 0 6px"><tr>
    <td style="height:6px;background:${track};border-radius:4px;padding:0" colspan="3"></td></tr>
    <tr><td width="${pin.toFixed(0)}%" style="font-size:0;line-height:0">&nbsp;</td>
    <td width="11" style="font-size:0;line-height:0"><div style="width:11px;height:11px;border-radius:50%;background:${valColor};margin-top:-9px"></div></td>
    <td style="font-size:0;line-height:0">&nbsp;</td></tr></table>`;
  return `<td width="33%" valign="top" style="padding:4px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid ${border};border-radius:12px">
    <tr><td style="padding:11px 12px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font-size:12px;font-weight:600;color:#64748b">${esc(r.label)}</td>
        <td align="right" style="width:19px"><div style="width:19px;height:19px;border-radius:50%;background:${iconBg};color:#fff;font-size:12px;line-height:19px;text-align:center;font-weight:700">${icon}</div></td>
      </tr></table>
      <div style="font-size:22px;font-weight:800;color:${valColor};margin-top:2px">${esc(r.value)}</div>
      ${bar}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font-size:11px;font-weight:700;color:${tagColor}">${esc(tag)}</td>
        <td align="right" style="font-size:10.5px;font-weight:600;color:#9aa7b4">${r.lo}–${r.hi}</td>
      </tr></table>
    </td></tr></table></td>`;
}

function readingRows(reads: MailReading[], L: (typeof T)["es"]) {
  const rows: string[] = [];
  for (let i = 0; i < reads.length; i += 3) {
    const cells = reads.slice(i, i + 3).map((r) => readingCell(r, L)).join("");
    const fill = 3 - reads.slice(i, i + 3).length;
    rows.push(`<tr>${cells}${'<td width="33%" style="padding:4px">&nbsp;</td>'.repeat(fill)}</tr>`);
  }
  return rows.join("");
}

export function poolVisitMail(o: {
  brand: Brand; lang: Lang; first: string; poolName: string | null; dateText: string; photoUrl: string | null;
  readings: MailReading[]; tasks: string[]; nextText: string | null; phone: string | null;
}): { subject: string; html: string; text: string } {
  const L = T[o.lang] ?? T.en;
  const who = o.poolName ? esc(o.poolName) : "";
  const check = `<span style="display:inline-block;width:17px;height:17px;border-radius:50%;background:${ACCENT};color:#fff;font-size:11px;line-height:17px;text-align:center;font-weight:700;margin-right:9px">✓</span>`;
  const tasks = o.tasks.length
    ? `<tr><td style="padding:2px 30px 0"><p style="margin:16px 0 4px;font-size:13px;font-weight:700;color:#0b1f3a">${esc(L.did)}</p>
       <table role="presentation" cellpadding="0" cellspacing="0">${o.tasks.map((x) => `<tr><td style="padding:4px 0;font-size:13.5px;color:#1f2937">${check}${esc(x)}</td></tr>`).join("")}</table></td></tr>`
    : "";
  const photo = o.photoUrl
    ? `<tr><td style="padding:14px 30px 0"><img src="${esc(o.photoUrl)}" alt="${esc(L.photoAlt)}" width="540" style="width:100%;max-width:540px;border-radius:12px;display:block;border:1px solid #e5e7eb" /></td></tr>`
    : "";
  const next = o.nextText
    ? `<tr><td style="padding:16px 30px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:10px"><tr>
       <td style="padding:13px 15px"><p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#64748b">${esc(L.next)}</p>
       <p style="margin:3px 0 0;font-size:15px;font-weight:700;color:#0b1f3a">${esc(o.nextText)}</p>
       <p style="margin:2px 0 0;font-size:12.5px;color:#94a3b8">${esc(L.nextSub)}</p></td></tr></table></td></tr>`
    : "";
  const footParts = [esc(o.brand.companyName), o.phone ? esc(o.phone) : "", `${esc(L.sentWith)} <b style="color:#0b1f3a">Bright</b><b style="color:#e8713a">Pro</b>`].filter(Boolean).join(" · ");

  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb">
<tr><td style="background:${ACCENT};height:6px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:24px 30px 4px">${o.brand.logoUrl ? logoImg(o.brand.logoUrl, o.brand.companyName, o.brand.logoSize, 200, 60) : `<p style="margin:0;font-size:20px;font-weight:800;color:#0b1f3a">${esc(o.brand.companyName)}</p>`}</td></tr>
<tr><td style="padding:12px 30px 0"><p style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:#64748b">${esc(o.dateText)}</p>
<p style="margin:3px 0 0;font-size:22px;font-weight:800;color:#0b1f3a">${esc(L.heading)}</p>
<p style="margin:7px 0 0;font-size:14.5px;line-height:1.55;color:#374151">${esc(L.intro(o.first))}</p></td></tr>
${photo}
<tr><td style="padding:16px 26px 0"><p style="margin:0 4px 6px;font-size:13px;font-weight:700;color:#0b1f3a">${esc(L.water)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${readingRows(o.readings, L)}</table></td></tr>
${tasks}
${next}
<tr><td style="padding:18px 30px 22px"></td></tr>
<tr><td style="padding:14px 30px 22px;border-top:1px solid #f1f5f9;color:#94a3b8;font-size:12px">${footParts}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [L.intro(o.first), "", L.water + ":", ...o.readings.map((r) => `- ${r.label}: ${r.value} (${r.lo}-${r.hi}) ${r.state === 0 ? L.ok : r.state < 0 ? L.low : L.high}`),
    o.tasks.length ? "\n" + L.did + ":\n" + o.tasks.map((x) => `- ${x}`).join("\n") : "", o.nextText ? `\n${L.next}: ${o.nextText}` : "", `\n${o.brand.companyName}${o.phone ? " · " + o.phone : ""}`].filter((x) => x !== "").join("\n");

  return { subject: L.subject(who), html, text };
}

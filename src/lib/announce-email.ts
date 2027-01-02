// Correo de los anuncios de BrightPro (admin › Mensajes). La vista previa del panel usa esta misma función: lo que se ve es lo que llega.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
export type AnnounceEmail = { origin: string; lang: "en" | "es"; label: string; title: string; body: string; bg: string; ink: string; accent: string; accentInk: string;
  image?: string | null; cta?: { label: string; url: string } | null; video?: string | null };

// Los renglones que empiezan con - o • salen como lista
function bodyHtml(text: string) {
  return text.trim().split(/\n{2,}/).map((block) => {
    const rows = block.split("\n"), out: string[] = []; let para: string[] = [];
    const flush = () => { if (para.length) { out.push(`<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#334155">${para.map(esc).join("<br>")}</p>`); para = []; } };
    const list: string[] = [];
    const flushList = () => { if (list.length) { out.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px">${list.map((x) => `<tr><td style="padding:4px 10px 4px 0;vertical-align:top;font-size:16px;line-height:1.5;color:#0f766e;font-weight:bold">&#10003;</td><td style="padding:4px 0;font-size:16px;line-height:1.5;color:#334155">${esc(x)}</td></tr>`).join("")}</table>`); list.length = 0; } };
    for (const r of rows) { const m = r.match(/^\s*[-•]\s+(.*)$/); if (m) { flush(); list.push(m[1]); } else { flushList(); para.push(r); } }
    flush(); flushList();
    return out.join("");
  }).join("");
}

export function announceEmail(o: AnnounceEmail) {
  const es = o.lang === "es";
  const button = o.cta ?? { label: es ? "Abrir BrightPro" : "Open BrightPro", url: `${o.origin}/dashboard` };
  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#0b1f3a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e9ee">
<tr><td align="center" style="padding:22px 28px"><img src="${esc(o.origin)}/logo-brightpro.png" alt="BrightPro" height="34" style="display:block;height:34px;width:auto;border:0"></td></tr>
<tr><td align="center" style="background:${o.bg};color:${o.ink};padding:34px 30px">
<p style="margin:0 0 10px;font-size:12px;letter-spacing:1.5px;font-weight:bold;color:${o.ink}">${esc(o.label)}</p>
<p style="margin:0;font-size:28px;line-height:1.25;font-weight:bold;color:${o.ink}">${esc(o.title)}</p></td></tr>
${o.image ? `<tr><td><img src="${esc(o.image)}" alt="" width="600" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ""}
<tr><td style="padding:28px 32px 8px">${bodyHtml(o.body)}</td></tr>
<tr><td align="center" style="padding:6px 32px 30px"><a href="${esc(button.url)}" style="display:inline-block;background:${o.accent};color:${o.accentInk};text-decoration:none;font-weight:bold;font-size:16px;padding:14px 30px;border-radius:10px">${esc(button.label)}</a>
${o.video ? `<p style="margin:16px 0 0"><a href="${esc(o.video)}" style="color:#0f766e;font-size:15px;font-weight:bold;text-decoration:none">&#9654; ${es ? "Ver el video" : "Watch the video"}</a></p>` : ""}</td></tr>
<tr><td align="center" style="padding:18px 30px;border-top:1px solid #eef1f4;color:#64748b;font-size:12.5px;line-height:1.5">${es ? "¿Tienes preguntas? Contesta este correo y te ayudamos." : "Questions? Reply to this email and we'll help."}<br>BrightPro</td></tr>
</table></td></tr></table></body></html>`;
}

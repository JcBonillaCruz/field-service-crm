// Paso N.3 · Correos de ayuda (solo servidor)
export const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
export const supportInbox = () => process.env.SUPPORT_EMAIL || "info@brillaseolocal.com";
export async function supportMail(m: { to: string; replyTo?: string; subject: string; html: string; text: string }) {
  const key = process.env.RESEND_API_KEY, from = process.env.SALES_FROM_EMAIL;
  if (!key || !from) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `BrightPro Support <${from}>`, to: [m.to], reply_to: m.replyTo || undefined, subject: m.subject, html: m.html, text: m.text }),
  }).catch(() => null);
  return Boolean(r?.ok);
}

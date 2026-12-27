import type { SupabaseClient } from "@supabase/supabase-js";
import { pushToCompany } from "@/lib/push";
import { sendSalesDoc } from "@/lib/sales-send";
import { QuoteSettings, money } from "@/lib/sales";
import { followupDays } from "@/lib/pipeline";
import { docLangOf } from "@/lib/doc-lang";

// =====================================================================
// Paso 11.6 · Seguimiento automático de cotizaciones sin respuesta (todas las compañías que lo encendieron).
// Corre una vez al día desde el cron. Por cada cotización enviada / vista, sin aceptar ni rechazar y sin vencer:
//   días desde que se envió ≥ días del siguiente seguimiento → manda el correo con el enlace y el PDF.
// Máximo 3 seguimientos; después del último se avisa a la oficina que llame.
// El mismo correo sale por /api/sales/send (Resend), con el nombre de la compañía como remitente.
// =====================================================================
type Row = {
  id: string; company_id: string; number: string; lead_id: string | null; customer_id: string | null; customer_name: string; emails: string[] | null;
  status: string; total: number; sent_at: string | null; expiry_date: string | null; followups_sent: number | null;
};

const firstName = (n: string) => (n || "").trim().split(/\s+/)[0] || "";

export function followupText(lang: "en" | "es", o: { name: string; number: string; company: string; n: number }) {
  const hi = o.name ? (lang === "es" ? `Hola ${o.name},` : `Hi ${o.name},`) : lang === "es" ? "Hola," : "Hi there,";
  if (lang === "es") {
    return {
      subject: o.n > 1 ? `Seguimos a sus órdenes · Cotización ${o.number}` : `Seguimiento de su cotización ${o.number}`,
      body: `${hi}\n\nQueremos dar seguimiento a la cotización ${o.number} que le enviamos. Si tiene alguna pregunta o quiere ajustar algo, con gusto le ayudamos.\n\nPuede verla y aceptarla aquí:\n{link}\n\nGracias,\n${o.company}`,
    };
  }
  return {
    subject: o.n > 1 ? `Still here to help · Quote ${o.number}` : `Following up on your quote ${o.number}`,
    body: `${hi}\n\nWe wanted to follow up on quote ${o.number} we sent you. If you have any questions or would like to adjust anything, we're happy to help.\n\nYou can view and accept it here:\n{link}\n\nThank you,\n${o.company}`,
  };
}

export async function processQuoteFollowups(db: SupabaseClient, origin: string) {
  const { data: prefs } = await db.from("sales_prefs").select("company_id, quote_settings").not("quote_settings", "is", null).limit(5000);
  const on = (prefs ?? []).filter((p) => (p.quote_settings as QuoteSettings | null)?.followup_on === true);
  if (!on.length) return 0;
  const today = new Date().toLocaleDateString("en-CA");
  let sent = 0;
  for (const p of on) {
    const companyId = p.company_id as string;
    const days = followupDays(p.quote_settings as QuoteSettings);
    const { data: rows } = await db.from("sales_docs")
      .select("id, company_id, number, lead_id, customer_id, customer_name, emails, status, total, sent_at, expiry_date, followups_sent")
      .eq("company_id", companyId).eq("kind", "quote").in("status", ["sent", "viewed"]).not("sent_at", "is", null).limit(1000);
    const due = ((rows ?? []) as Row[]).filter((q) => {
      const n = Number(q.followups_sent) || 0;
      if (n >= days.length) return false;
      if (q.expiry_date && q.expiry_date < today) return false;
      return (Date.now() - new Date(q.sent_at!).getTime()) / 86400000 >= days[n];
    });
    if (!due.length) continue;
    const { data: co } = await db.from("companies").select("name").eq("id", companyId).maybeSingle();
    const company = (co?.name as string | undefined) || "";
    for (const q of due.slice(0, 50)) {
      const n = (Number(q.followups_sent) || 0) + 1;
      // Se marca primero (una sola vez aunque el cron corra dos veces): si otro proceso ya lo tomó, no se repite
      const { data: claimed } = await db.from("sales_docs").update({ followups_sent: n, last_followup_at: new Date().toISOString() })
        .eq("id", q.id).eq("followups_sent", n - 1).select("id");
      if (!claimed?.length) continue;
      const to = (q.emails ?? []).filter(Boolean);
      if (!to.length) {
        await db.from("sales_activity").insert({ company_id: companyId, entity: "quote", entity_id: q.id, actor_name: "BrightPro", message: `Automatic follow-up ${n} skipped: the quote has no email`, detail: null });
        if (n === 1) await pushToCompany(companyId, { title: `📞 Call about quote ${q.number}`, body: `${q.customer_name} · ${money(q.total)} · no answer yet and no email to follow up`, url: `/dashboard/quotes/${q.id}`, tag: `fu-${q.id}` }).catch(() => 0);
        continue;
      }
      let lang: "en" | "es" = "en";
      if (q.customer_id) {
        const { data: c } = await db.from("customers").select("language, first_name").eq("id", q.customer_id).maybeSingle();
        lang = docLangOf((c as { language?: string | null } | null)?.language) === "es" ? "es" : "en";
      } else if (q.lead_id) {
        const { data: l } = await db.from("leads").select("lang").eq("id", q.lead_id).maybeSingle();
        lang = (l as { lang?: string } | null)?.lang === "es" ? "es" : "en";
      }
      const txt = followupText(lang, { name: firstName(q.customer_name), number: q.number, company, n });
      const r = await sendSalesDoc({
        supabase: db, companyId, actor: { name: "BrightPro", email: "" }, id: q.id, to, subject: txt.subject, body: txt.body,
        attachPdf: true, origin, lang, followup: n,
      }).catch((e) => ({ ok: false as const, status: 500, error: String(e) }));
      if (!r.ok) {
        // No salió: se regresa el contador para intentarlo mañana
        await db.from("sales_docs").update({ followups_sent: n - 1 }).eq("id", q.id).eq("followups_sent", n);
        continue;
      }
      sent++;
      const last = n >= days.length;
      await pushToCompany(companyId, {
        title: last ? `📞 Quote ${q.number}: last follow-up sent` : `✉️ Quote ${q.number}: follow-up ${n} sent`,
        body: last ? `${q.customer_name} · ${money(q.total)} · still no answer — give them a call` : `${q.customer_name} · ${money(q.total)}`,
        url: `/dashboard/pipeline`, tag: `fu-${q.id}`,
      }).catch(() => 0);
    }
  }
  return sent;
}

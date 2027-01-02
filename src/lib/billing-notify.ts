import type { SupabaseClient } from "@supabase/supabase-js";
import { Billing, accessOf, lastDay, usd0 } from "@/lib/billing";
import { Brand, emailShell, sendEmail, userEmails } from "@/lib/jobs-notify";
import { pushToUsers } from "@/lib/push";
import { platformSettings } from "@/lib/platform";
import { AdminCompany, accessOfRow } from "@/lib/admin-data";

// =====================================================================
// Paso 6.25 · Avisos de cobro (corre en el cron diario de las 8 am de Dallas)
//  - Al dueño de cada empresa: faltan 7, 3 y 1 día, y el día que se bloquea. Correo + aviso en el celular.
//  - A Juan (summary_emails): resumen del día — vencen hoy, bloqueadas, próximas 7 días, cobrado en el mes.
// =====================================================================
const COPY = {
  en: {
    subj: (d: number) => d <= 0 ? "Your BrightPro access has ended" : d === 1 ? "Your BrightPro access ends tonight" : `Your BrightPro access ends in ${d} days`,
    head: (d: number, trial: boolean) => d <= 0 ? (trial ? "Your free trial has ended" : "Your plan has ended") : d === 1 ? "Last day of access" : trial ? `${d} days left in your free trial` : `Your plan renews in ${d} days`,
    intro: (company: string, date: string, d: number) => d <= 0 ? `Full access for ${company} ended on ${date}. You can sign in, see and download all your data, but you can't add or change anything. Activate a plan and everything comes back right away.` : `${company} has access through ${date}. After midnight that day (Dallas time) you'll be able to see and download everything, but not add or change anything. Renew now so your team keeps working without interruption.`,
    plans: "Plans", pay: "How to pay", btn: "Open BrightPro", foot: "BrightPro · Reply to this email if you have any questions.",
    push: (d: number) => d <= 0 ? "Your BrightPro access ended. Tap to see how to activate it." : d === 1 ? "Your BrightPro access ends tonight at midnight." : `Your BrightPro access ends in ${d} days.`,
  },
  es: {
    subj: (d: number) => d <= 0 ? "Tu acceso a BrightPro terminó" : d === 1 ? "Tu acceso a BrightPro termina esta noche" : `Tu acceso a BrightPro termina en ${d} días`,
    head: (d: number, trial: boolean) => d <= 0 ? (trial ? "Tu prueba gratis terminó" : "Tu plan terminó") : d === 1 ? "Último día de acceso" : trial ? `Quedan ${d} días de tu prueba gratis` : `Tu plan se renueva en ${d} días`,
    intro: (company: string, date: string, d: number) => d <= 0 ? `El acceso completo de ${company} terminó el ${date}. Puedes entrar, ver y descargar toda tu información, pero no agregar ni cambiar nada. Activa un plan y todo vuelve de inmediato.` : `${company} tiene acceso hasta el ${date}. Después de la medianoche de ese día (hora de Dallas) podrás ver y descargar todo, pero no agregar ni cambiar nada. Renueva ahora para que tu equipo siga trabajando sin pausas.`,
    plans: "Planes", pay: "Cómo pagar", btn: "Abrir BrightPro", foot: "BrightPro · Responde a este correo si tienes preguntas.",
    push: (d: number) => d <= 0 ? "Tu acceso a BrightPro terminó. Toca para ver cómo activarlo." : d === 1 ? "Tu acceso a BrightPro termina esta noche a medianoche." : `Tu acceso a BrightPro termina en ${d} días.`,
  },
};

export async function processBillingNotices(db: SupabaseClient, origin: string) {
  const s = await platformSettings();
  const today = new Date().toISOString().slice(0, 10);
  const brand: Brand = { companyName: "BrightPro", logoUrl: `${origin}/logo-brightpro.png`, replyTo: s.summary_emails[0] ?? null, timezone: "America/Chicago" };
  const { data: bills } = await db.from("company_billing").select("company_id, plan, access_until, suspended, suspended_reason, founder, notes, created_at, companies ( name )").neq("plan", "courtesy").eq("suspended", false);
  // Paso 10.4: con cobro automático al día no se avisa "tu acceso termina" (Stripe cobra solo un día antes)
  const { data: autos } = await db.from("company_billing").select("company_id").eq("auto_renew", true).is("last_charge_error", null);
  const autoIds = new Set(((autos ?? []) as { company_id: string }[]).map((r) => r.company_id));
  let sent = 0;
  for (const raw of (bills ?? []) as unknown as (Billing & { companies: { name: string } | null })[]) {
    if (autoIds.has(raw.company_id)) continue;
    const a = accessOf(raw);
    if (a.unpaid) continue; // compañía extra sin pagar: nunca tuvo prueba, no se le avisa que "terminó"
    const ended = a.state === "expired" && Date.now() - new Date(raw.access_until).getTime() < 86400000;
    const d = ended ? 0 : a.daysLeft;
    if (!ended && ![7, 3, 1].includes(d)) continue;
    const key = `bill-${raw.company_id}-${d}-${raw.access_until.slice(0, 10)}`;
    const { error } = await db.from("push_log").insert({ key, company_id: raw.company_id });
    if (error) continue; // ya se avisó
    const { data: owners } = await db.from("company_members").select("user_id").eq("company_id", raw.company_id).in("role", ["owner", "manager"]).eq("is_active", true);
    const ids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
    if (!ids.length) continue;
    const { data: langs } = await db.from("profiles").select("id, language").in("id", ids);
    const lang = ((langs ?? []) as { language: string | null }[]).some((l) => l.language === "es") ? "es" : "en";
    const c = COPY[lang];
    const name = raw.companies?.name ?? "BrightPro";
    const date = lastDay(raw.access_until, lang === "es" ? "es-US" : "en-US");
    const trial = raw.plan === "trial" || raw.plan === "beta";
    const p = s.prices;
    const plans = lang === "es"
      ? `${usd0(p.monthly)}/mes · ${usd0(p.quarterly)} 3 meses · ${usd0(p.semiannual)} 6 meses · ${usd0(p.annual)} al año`
      : `${usd0(p.monthly)}/mo · ${usd0(p.quarterly)} 3 months · ${usd0(p.semiannual)} 6 months · ${usd0(p.annual)} a year`;
    const pay = `${s.pay_methods} · ${s.pay_phone}`;
    const emails = Array.from((await userEmails(db, ids)).values()).map((u) => u.email);
    const html = emailShell({ brand, heading: c.head(d, trial), intro: c.intro(name, date, d), rows: [[c.plans, plans], [c.pay, pay]], button: { label: c.btn, url: `${origin}/dashboard` }, footer: c.foot });
    if (await sendEmail({ brand, to: emails, subject: c.subj(d), html, text: `${c.head(d, trial)}\n\n${c.intro(name, date, d)}\n\n${c.plans}: ${plans}\n${c.pay}: ${pay}` })) sent++;
    await pushToUsers(raw.company_id, ids, { title: "BrightPro", body: c.push(d), url: "/dashboard", tag: `bill-${raw.company_id}` }).catch(() => 0);
  }

  // Resumen diario para Juan
  const { error: dup } = await db.from("push_log").insert({ key: `bill-summary-${today}`, company_id: null });
  if (!dup && s.summary_emails.length) {
    const { data } = await db.rpc("admin_companies");
    const rows = ((data ?? []) as AdminCompany[]).map((c) => ({ c, a: accessOfRow(c) })).filter((x) => x.a.state !== "courtesy");
    const line = (x: (typeof rows)[number]) => `${x.c.name}${x.c.phone ? ` (${x.c.phone})` : ""}${x.a.until ? ` · último día ${lastDay(x.a.until, "es-US")}` : ""}`;
    const todayL = rows.filter((x) => (x.a.state === "trial" || x.a.state === "beta" || x.a.state === "active") && x.a.daysLeft <= 1);
    const blocked = rows.filter((x) => x.a.state === "expired" || x.a.state === "suspended");
    const week = rows.filter((x) => (x.a.state === "trial" || x.a.state === "beta" || x.a.state === "active") && x.a.daysLeft > 1 && x.a.daysLeft <= 7);
    const month = new Date(); month.setDate(1);
    const { data: pays } = await db.from("billing_payments").select("amount, refunded").gte("paid_on", month.toISOString().slice(0, 10));
    const income = ((pays ?? []) as { amount: number; refunded: number }[]).reduce((t, p) => t + Number(p.amount || 0) - Number(p.refunded || 0), 0);
    if (todayL.length || blocked.length || week.length) {
      const list = (xs: typeof rows) => xs.length ? xs.map(line).join(" | ") : "—";
      const html = emailShell({ brand, heading: `Cobros de hoy · ${todayL.length} vencen hoy`, intro: `Resumen de BrightPro del ${new Date().toLocaleDateString("es-US", { timeZone: "America/Chicago", dateStyle: "long" })}.`,
        rows: [["Vencen hoy", list(todayL)], ["Próx. 7 días", list(week)], ["Bloqueadas", list(blocked)], ["Cobrado mes", usd0(income)]], button: { label: "Abrir el panel", url: `${origin}/admin` }, footer: "BrightPro Admin" });
      if (await sendEmail({ brand, to: s.summary_emails, subject: `BrightPro: ${todayL.length} vencen hoy, ${week.length} esta semana`, html, text: `Vencen hoy: ${list(todayL)}\nPróx. 7 días: ${list(week)}\nBloqueadas: ${list(blocked)}\nCobrado mes: ${usd0(income)}` })) sent++;
    }
  }
  return sent;
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { brandOf, emailShell, sendEmail, userEmails } from "@/lib/jobs-notify";
import { pushToUsers } from "@/lib/push";

// =====================================================================
// Financing · recordatorio de cuotas (cron diario, 8 am de Dallas)
// A los dueños y managers de cada compañía: faltan 2 días, falta 1 día y el mismo día de la cuota.
// Llega al celular (push) y al correo. La campanita lo muestra sola desde 2 días antes (lib/financing.ts).
// La próxima fecha se calcula igual que financing_list(): primera fecha + (lo pagado ÷ cuota) meses.
// =====================================================================
const r2 = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const chicagoToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const toUtc = (s: string) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, d); };
const diff = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
function addMonths(s: string, k: number) {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + k, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}
const longDay = (s: string, lang: "en" | "es") => new Date(toUtc(s)).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });

const COPY = {
  en: {
    when: (d: number) => (d < 0 ? "hasn't been recorded" : d === 0 ? "is due today" : d === 1 ? "is due tomorrow" : `is due in ${d} days`),
    head: (name: string, d: number) => `Payment for ${name} ${d < 0 ? "hasn't been recorded" : d === 0 ? "is due today" : d === 1 ? "is due tomorrow" : `is due in ${d} days`}`,
    intro: (company: string) => `This is a reminder from ${company}'s Financing so the payment isn't forgotten. Once you pay, tap Record payment in BrightPro (or let it go to Expenses by itself if that box is on).`,
    item: "Purchase", to: "Pay to", amount: "Payment", date: "Due date", owed: "Still owed", btn: "Open Financing", foot: "BrightPro · Financing reminders go to the owner and managers 2 days before, 1 day before and on the due date.",
  },
  es: {
    when: (d: number) => (d < 0 ? "sigue sin anotarse" : d === 0 ? "vence hoy" : d === 1 ? "vence mañana" : `vence en ${d} días`),
    head: (name: string, d: number) => `El pago de ${name} ${d < 0 ? "sigue sin anotarse" : d === 0 ? "vence hoy" : d === 1 ? "vence mañana" : `vence en ${d} días`}`,
    intro: (company: string) => `Recordatorio de Financing de ${company} para que no se te pase el pago. Cuando pagues, toca Record payment en BrightPro (o deja que entre solo a Expenses si esa casilla está prendida).`,
    item: "Compra", to: "A quién", amount: "Cuota", date: "Fecha de pago", owed: "Lo que se debe", btn: "Abrir Financing", foot: "BrightPro · Los avisos de Financing llegan al dueño y a los managers 2 días antes, 1 día antes y el día del pago.",
  },
};

// Faltan 2 días, 1 día, el mismo día y, si no se anota, los días 1, 3 y 7 después (Paso F.1)
const DAYS = [2, 1, 0, -1, -3, -7];
type Purchase = { id: string; company_id: string; name: string; vendor: string | null; total: number; down_payment: number; opening_paid: number; monthly_payment: number; first_due: string };

export async function processFinancingReminders(db: SupabaseClient, origin: string) {
  const today = chicagoToday();
  const { data: rows, error } = await db.from("financed_purchases").select("id, company_id, name, vendor, total, down_payment, opening_paid, monthly_payment, first_due").limit(5000);
  if (error || !rows?.length) return 0;
  const list = rows as Purchase[];
  const { data: pays } = await db.from("financing_payments").select("purchase_id, kind, amount, expense_id").in("purchase_id", list.map((p) => p.id)).eq("kind", "installment");
  const expIds = ((pays ?? []) as { expense_id: string | null }[]).map((p) => p.expense_id).filter(Boolean) as string[];
  const expAmt = new Map<string, number>();
  if (expIds.length) {
    const { data: ex } = await db.from("expenses").select("id, amount").in("id", expIds);
    for (const e of (ex ?? []) as { id: string; amount: number }[]) expAmt.set(e.id, Number(e.amount) || 0);
  }
  const tracked = new Map<string, number>();
  for (const p of (pays ?? []) as { purchase_id: string; amount: number; expense_id: string | null }[]) {
    const a = p.expense_id && expAmt.has(p.expense_id) ? expAmt.get(p.expense_id)! : Number(p.amount) || 0;
    tracked.set(p.purchase_id, (tracked.get(p.purchase_id) ?? 0) + a);
  }

  // Lo que toca avisar hoy, agrupado por compañía
  const due = new Map<string, { p: Purchase; days: number; next: string; amount: number; owed: number }[]>();
  for (const p of list) {
    const monthly = Number(p.monthly_payment) || 0;
    if (monthly <= 0 || !p.first_due) continue;
    const t = tracked.get(p.id) ?? 0;
    const owed = r2(Math.max(0, Number(p.total) - Number(p.down_payment) - Number(p.opening_paid) - t));
    if (owed <= 0.004) continue;
    const next = addMonths(p.first_due, Math.floor(t / monthly + 0.0001));
    const days = diff(today, next);
    if (!DAYS.includes(days)) continue;
    const arr = due.get(p.company_id) ?? [];
    arr.push({ p, days, next, amount: r2(Math.min(owed, monthly)), owed });
    due.set(p.company_id, arr);
  }

  let sent = 0;
  for (const [companyId, items] of Array.from(due.entries())) {
    const { data: members } = await db.from("company_members").select("user_id").eq("company_id", companyId).in("role", ["owner", "manager"]).eq("is_active", true);
    const ids = ((members ?? []) as { user_id: string }[]).map((m) => m.user_id);
    if (!ids.length) continue;
    const { data: langs } = await db.from("profiles").select("id, language").in("id", ids);
    const lang = ((langs ?? []) as { language: string | null }[]).some((l) => l.language === "es") ? "es" : "en";
    const c = COPY[lang];
    const brand = await brandOf(db, companyId);
    const emails = Array.from((await userEmails(db, ids)).values()).map((u) => u.email);
    for (const it of items) {
      const key = `fin-${it.p.id}-${it.next}-${it.days}`;
      const { error: dup } = await db.from("push_log").insert({ key, company_id: companyId });
      if (dup) continue; // ya se avisó
      const subject = c.head(it.p.name, it.days);
      const rowsTxt: [string, string][] = [[c.item, it.p.name], [c.to, it.p.vendor ?? ""], [c.amount, usd(it.amount)], [c.date, longDay(it.next, lang)], [c.owed, usd(it.owed)]];
      const html = emailShell({ brand, heading: subject, intro: c.intro(brand.companyName), rows: rowsTxt, button: { label: c.btn, url: `${origin}/dashboard/financing` }, footer: c.foot });
      if (it.days >= 0 && await sendEmail({ brand, to: emails, subject: `${it.days === 0 ? "⏰ " : ""}${subject}`, html, text: `${subject}\n\n${rowsTxt.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${origin}/dashboard/financing` })) sent++;
      await pushToUsers(companyId, ids, {
        title: `${it.days <= 0 ? "⏰" : "📅"} ${it.p.name} ${c.when(it.days)}`,
        body: `${usd(it.amount)}${it.p.vendor ? ` · ${it.p.vendor}` : ""} · ${longDay(it.next, lang)}`,
        url: "/dashboard/financing", tag: `fin-${it.p.id}`,
      }).catch(() => 0);
    }
  }
  return sent;
}

// =====================================================================
// Paso F.1 · Gastos fijos que se pagan a mano (renta, luz…): el mismo recordatorio que la troca.
// Correo y celular 2 días antes, 1 día antes y ese día; después, solo celular hasta que se anote. Los automáticos no avisan.
// =====================================================================
const BILL = {
  en: { head: (n: string, d: number) => (d < 0 ? `${n}: payment not recorded yet` : d === 0 ? `Time to pay ${n} today` : d === 1 ? `${n} is due tomorrow` : `${n} is due in ${d} days`),
    intro: (c: string) => `Reminder from ${c}'s fixed expenses. Once you pay, tap Record payment in BrightPro and write the exact amount.`, item: "Expense", amount: "Amount", date: "Pay date", btn: "Record payment",
    foot: "BrightPro · These reminders go to the owner and managers 2 days before, 1 day before and on the date." },
  es: { head: (n: string, d: number) => (d < 0 ? `${n}: falta anotar el pago` : d === 0 ? `Hoy toca pagar ${n}` : d === 1 ? `Mañana toca pagar ${n}` : `En ${d} días toca pagar ${n}`),
    intro: (c: string) => `Recordatorio de los gastos fijos de ${c}. Cuando pagues, toca Anotar pago en BrightPro y escribe cuánto fue.`, item: "Gasto", amount: "Monto", date: "Fecha de pago", btn: "Anotar pago",
    foot: "BrightPro · Estos avisos llegan al dueño y a los gerentes 2 días antes, 1 día antes y ese día." },
};
export async function processRecurringReminders(db: SupabaseClient, origin: string) {
  const today = chicagoToday();
  const plus2 = new Date(toUtc(today) + 2 * 86400000).toISOString().slice(0, 10), back7 = new Date(toUtc(today) - 7 * 86400000).toISOString().slice(0, 10);
  const { data } = await db.from("recurring_expenses").select("id, company_id, vendor, category, amount, next_date").eq("is_active", true).eq("auto_pay", false).gte("next_date", back7).lte("next_date", plus2).limit(5000);
  const by = new Map<string, { id: string; vendor: string | null; category: string; amount: number; next_date: string; days: number }[]>();
  for (const r of (data ?? []) as { id: string; company_id: string; vendor: string | null; category: string; amount: number; next_date: string }[]) {
    const days = diff(today, r.next_date);
    if (DAYS.includes(days)) by.set(r.company_id, [...(by.get(r.company_id) ?? []), { ...r, days }]);
  }
  let sent = 0;
  for (const [companyId, items] of Array.from(by.entries())) {
    const { data: members } = await db.from("company_members").select("user_id").eq("company_id", companyId).in("role", ["owner", "manager"]).eq("is_active", true);
    const ids = ((members ?? []) as { user_id: string }[]).map((m) => m.user_id);
    if (!ids.length) continue;
    const { data: langs } = await db.from("profiles").select("id, language").in("id", ids);
    const lang = ((langs ?? []) as { language: string | null }[]).some((l) => l.language === "es") ? "es" : "en";
    const c = BILL[lang], brand = await brandOf(db, companyId);
    const emails = Array.from((await userEmails(db, ids)).values()).map((u) => u.email);
    for (const it of items) {
      const { error: dup } = await db.from("push_log").insert({ key: `rec-${it.id}-${it.next_date}-${it.days}`, company_id: companyId });
      if (dup) continue; // ya se avisó
      const name = it.vendor || it.category, subject = c.head(name, it.days), url = `${origin}/dashboard/expenses`;
      const rows: [string, string][] = [[c.item, name], [c.amount, usd(Number(it.amount))], [c.date, longDay(it.next_date, lang)]];
      if (it.days >= 0 && await sendEmail({ brand, to: emails, subject, html: emailShell({ brand, heading: subject, intro: c.intro(brand.companyName), rows, button: { label: c.btn, url }, footer: c.foot }),
        text: `${subject}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${url}` })) sent++;
      await pushToUsers(companyId, ids, { title: `${it.days <= 0 ? "⏰" : "📅"} ${subject}`, body: `${usd(Number(it.amount))} · ${longDay(it.next_date, lang)}`, url: "/dashboard/expenses", tag: `rec-${it.id}` }).catch(() => 0);
    }
  }
  return sent;
}

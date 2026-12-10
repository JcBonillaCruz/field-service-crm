import type { SupabaseClient } from "@supabase/supabase-js";
import { money, round2 } from "@/lib/sales";
import { pushToCompany } from "@/lib/push";
import { brandOf, emailShell, sendEmail, userEmails } from "@/lib/jobs-notify";
import { cardPct } from "@/lib/card-price";
import { ACCOUNT_INCLUDE, StripeAccountV2, accountState, stripe, stripeV2 } from "@/lib/stripe";

// =====================================================================
// Paso 10 · Lo que pasa cuando Stripe avisa (webhook) o cuando el cliente regresa de pagar.
// Todo con la llave de servicio (db = admin()). Cada función se puede llamar dos veces sin duplicar nada.
// =====================================================================

type Charge = {
  id: string; payment_intent?: string | null; amount: number; amount_refunded: number; application_fee_amount?: number | null;
  payment_method_details?: { type?: string; card?: { last4?: string; brand?: string }; us_bank_account?: { last4?: string; bank_name?: string } } | null;
  balance_transaction?: { fee?: number } | string | null;
};
type PaymentIntent = { id: string; latest_charge?: Charge | string | null; application_fee_amount?: number | null };
export type CheckoutSession = {
  id: string; amount_total: number | null; payment_status: "paid" | "unpaid" | "no_payment_required"; status?: string; livemode?: boolean;
  metadata?: Record<string, string> | null; payment_intent?: PaymentIntent | string | null;
};

const dateIn = (tz: string) => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
};

// Paso 10b: % del precio con tarjeta de la empresa (0 si no cobra en línea o lo tiene apagado)
export async function cardPctFor(db: SupabaseClient | null, companyId: string) {
  if (!db || !process.env.STRIPE_SECRET_KEY) return { pct: 0, active: false };
  const { data } = await db.from("stripe_accounts").select("charges_enabled, card_pct").eq("company_id", companyId).maybeSingle();
  return { pct: data?.charges_enabled ? cardPct(data.card_pct) : 0, active: Boolean(data?.charges_enabled) };
}

// Paso 10d: % que ve el cliente en ESTA factura. Se fija la primera vez que la factura sale al cliente
// (con saldo pendiente), para que cambiar el ajuste después no cambie facturas ya enviadas.
export async function docCardPct(db: SupabaseClient | null, doc: { id: string; company_id: string; kind: string; card_pct?: number | null; total: number; amount_paid: number; written_off: number }) {
  if (doc.kind !== "invoice") return 0;
  if (doc.card_pct != null) return cardPct(doc.card_pct);
  const { pct } = await cardPctFor(db, doc.company_id);
  const bal = Number(doc.total) - Number(doc.amount_paid) - Number(doc.written_off);
  if (pct > 0 && bal > 0.004 && db) {
    await db.from("sales_docs").update({ card_pct: pct }).eq("id", doc.id).is("card_pct", null);
    return pct;
  }
  return 0;
}

export async function syncAccount(db: SupabaseClient, accountId: string) {
  const a = await stripeV2<StripeAccountV2>(`/v2/core/accounts/${accountId}`, { query: ACCOUNT_INCLUDE });
  const state = accountState(a);
  await db.from("stripe_accounts").update(state).eq("account_id", accountId);
  return state;
}

export async function getSession(sessionId: string, accountId: string) {
  return stripe<CheckoutSession>(`/v1/checkout/sessions/${sessionId}`, { account: accountId, params: { expand: ["payment_intent.latest_charge.balance_transaction"] } });
}

// Igual que refreshInvoicePaid (sales-client), pero en el servidor
export async function refreshInvoicePaidServer(db: SupabaseClient, invoiceId: string) {
  const [{ data: inv }, { data: rows }] = await Promise.all([
    db.from("sales_docs").select("id, total, status").eq("id", invoiceId).maybeSingle(),
    db.from("sales_payments").select("kind, amount").eq("invoice_id", invoiceId),
  ]);
  if (!inv) return;
  const list = rows ?? [];
  const dep = round2(list.filter((p) => p.kind === "deposit").reduce((s, p) => s + Number(p.amount), 0));
  const paid = round2(list.filter((p) => p.kind === "payment" || p.kind === "deposit").reduce((s, p) => s + Number(p.amount), 0));
  const off = round2(list.filter((p) => p.kind === "write_off").reduce((s, p) => s + Number(p.amount), 0));
  const bal = round2(Number(inv.total) - paid - off);
  let status = inv.status as string;
  if (status !== "void") {
    if (off > 0 && bal <= 0) status = "written_off";
    else if (bal <= 0 && Number(inv.total) > 0) status = "paid";
    else if (["draft", "paid", "written_off", "partially_paid", "sent", "viewed"].includes(status)) status = paid > 0 ? "partially_paid" : status === "draft" ? "draft" : status === "viewed" ? "viewed" : "sent";
  }
  await db.from("sales_docs").update({ amount_paid: paid, written_off: off, deposit_applied: dep, status, updated_at: new Date().toISOString() }).eq("id", invoiceId);
}

// Aviso a la oficina: push + correo a dueño, gerente y oficina (la campana sale sola de sales_activity con actor "Customer")
export async function tellOffice(db: SupabaseClient, companyId: string, o: { title: string; body: string; url: string; tag: string; heading: string; intro: string; rows: [string, string][]; origin?: string }) {
  await pushToCompany(companyId, { title: o.title, body: o.body, url: o.url, tag: o.tag }).catch(() => 0);
  try {
    const { data: mem } = await db.from("company_members").select("user_id").eq("company_id", companyId).eq("is_active", true).in("role", ["owner", "manager", "office"]);
    const ids = (mem ?? []).map((m) => m.user_id as string);
    if (!ids.length) return;
    const [brand, people] = await Promise.all([brandOf(db, companyId), userEmails(db, ids)]);
    const to = Array.from(people.values()).map((p) => p.email);
    const link = o.origin ? `${o.origin}${o.url}` : undefined;
    await sendEmail({
      brand, to, subject: o.title,
      html: emailShell({ brand, heading: o.heading, intro: o.intro, rows: o.rows, button: link ? { label: "Open invoice", url: link } : undefined, footer: "BrightPro · Online payments" }),
      text: `${o.intro}\n${o.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}${link ? `\n${link}` : ""}`,
    });
  } catch { /* el correo es opcional */ }
}

const methodOf = (c: Charge | null) => {
  const pm = c?.payment_method_details;
  if (pm?.type === "us_bank_account") return { method: "bank", last4: pm.us_bank_account?.last4 ?? null, label: `${pm.us_bank_account?.bank_name ?? "Bank"} •••• ${pm.us_bank_account?.last4 ?? ""}`.trim() };
  if (pm?.card) return { method: "card", last4: pm.card.last4 ?? null, label: `${(pm.card.brand ?? "Card").replace(/^\w/, (x) => x.toUpperCase())} •••• ${pm.card.last4 ?? ""}`.trim() };
  return { method: pm?.type ?? "card", last4: null, label: "Online" };
};

// El cliente pagó (o empezó un pago con banco). Devuelve "paid" | "processing" | "ignored".
export async function recordSession(db: SupabaseClient, s: CheckoutSession, accountId: string, origin?: string) {
  const docId = s.metadata?.doc_id, companyId = s.metadata?.company_id;
  if (!docId || !companyId || !s.amount_total) return "ignored" as const;
  const { data: acct } = await db.from("stripe_accounts").select("company_id").eq("account_id", accountId).maybeSingle();
  if (!acct || acct.company_id !== companyId) return "ignored" as const; // la cuenta no es de esa empresa
  const { data: inv } = await db.from("sales_docs").select("id, number, customer_id, customer_name, company_id").eq("id", docId).eq("company_id", companyId).maybeSingle();
  if (!inv) return "ignored" as const;

  const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
  const charge = pi && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const m = methodOf(charge);
  const amount = round2(s.amount_total / 100);
  // Paso 10b: lo que se abona a la factura; si pagó el precio con tarjeta, la diferencia va a Entradas de dinero
  const appliedMeta = Number(s.metadata?.applied_cents);
  const applied = Number.isFinite(appliedMeta) && appliedMeta > 0 && appliedMeta <= s.amount_total ? round2(appliedMeta / 100) : amount;
  const extra = round2(amount - applied);
  let bt = charge && typeof charge.balance_transaction === "object" ? charge.balance_transaction : null;
  // Paso 10g: a veces Stripe aún no calcula la tarifa al terminar el pago; se vuelve a preguntar unos segundos
  if (!bt && charge?.id && s.payment_status === "paid") bt = await feeLater(charge.id, accountId);
  const fee = round2((bt?.fee ?? 0) / 100);
  const appFee = round2((charge?.application_fee_amount ?? pi?.application_fee_amount ?? 0) / 100);

  await db.from("stripe_payments").upsert({
    company_id: companyId, invoice_id: docId, account_id: accountId, checkout_session_id: s.id, amount, applied, card_extra: extra, live: Boolean(s.livemode), status: "processing",
  }, { onConflict: "checkout_session_id", ignoreDuplicates: true });
  await db.from("stripe_payments").update({
    payment_intent_id: pi?.id ?? null, charge_id: charge?.id ?? null, method: m.method, last4: m.last4, app_fee: appFee, updated_at: new Date().toISOString(),
  }).eq("checkout_session_id", s.id);

  const brand = await brandOf(db, companyId);
  const url = `/dashboard/invoices/${docId}`;
  if (s.payment_status !== "paid") {
    // Pago con banco (ACH): queda "en proceso" hasta que el banco confirma
    const { data: row } = await db.from("stripe_payments").select("id, sales_payment_id, status").eq("checkout_session_id", s.id).maybeSingle();
    const { data: seen } = await db.from("sales_activity").select("id").eq("entity_id", docId).ilike("detail", `%${s.id}%`).limit(1);
    if (row?.status === "processing" && !seen?.length) {
      await db.from("sales_activity").insert({ company_id: companyId, entity: "invoice", entity_id: docId, actor_name: "Customer",
        message: `Bank payment of ${money(amount)} started by the customer`, detail: `${inv.number} · ${m.label} · Clears in about 4 business days (${s.id})` });
      await tellOffice(db, companyId, { title: `🏦 ${inv.customer_name} started a bank payment of ${money(amount)}`, body: `Invoice ${inv.number} · in process (about 4 business days)`, url, tag: `pay-${s.id}`,
        heading: "Bank payment in process", intro: `${inv.customer_name} paid invoice ${inv.number} from their bank. The money usually clears in about 4 business days; BrightPro will mark it paid when it does.`,
        rows: [["Invoice", inv.number], ["Customer", inv.customer_name], ["Amount", money(amount)], ["Method", m.label]], origin });
    }
    return "processing" as const;
  }

  // Solo una llamada gana: pasa de "processing" a "succeeded" y registra el pago
  const { data: claimed } = await db.from("stripe_payments").update({ status: "succeeded", fee, updated_at: new Date().toISOString() })
    .eq("checkout_session_id", s.id).eq("status", "processing").select("id").maybeSingle();
  if (!claimed) return "paid" as const; // ya estaba registrado

  const { data: sp } = await db.from("sales_payments").insert({
    company_id: companyId, invoice_id: docId, kind: "payment", amount: applied, paid_on: dateIn(brand.timezone), mode: m.method === "bank" ? "Bank Transfer" : "Credit Card",
    reference: `Online · ${m.label}`, notes: extra > 0 ? `Paid online with Stripe · card price ${money(amount)}` : "Paid online with Stripe", created_by_name: "Customer", stripe_payment_id: claimed.id,
  }).select("id").single();
  let expenseId: string | null = null;
  if (fee > 0) {
    const { data: ex } = await db.from("expenses").insert({
      company_id: companyId, expense_date: dateIn(brand.timezone), category: "Bank & Card Fees", vendor: "Stripe", amount: fee, payment_mode: "Stripe",
      reference: inv.number, notes: `Online payment fee for ${inv.number} (${m.label})${appFee > 0 ? ` · includes BrightPro fee ${money(appFee)}` : ""}`,
      doc_id: docId, customer_id: inv.customer_id, created_by_name: "BrightPro",
    }).select("id").single();
    expenseId = (ex?.id as string) ?? null;
  }
  let incomeId: string | null = null;
  if (extra > 0) {
    const { data: inc } = await db.from("other_income").insert({
      company_id: companyId, income_date: dateIn(brand.timezone), category: "Card price", payer: inv.customer_name, customer_id: inv.customer_id, amount: extra,
      payment_mode: "Stripe", reference: inv.number, notes: `Card price difference for ${inv.number} (paid ${money(amount)} by card; invoice ${money(applied)})`, created_by_name: "BrightPro",
    }).select("id").single();
    incomeId = (inc?.id as string) ?? null;
  }
  await db.from("stripe_payments").update({ sales_payment_id: sp?.id ?? null, expense_id: expenseId, income_id: incomeId }).eq("id", claimed.id);
  if (extra > 0) await bumpCardPaid(db, docId, applied); // Paso 10d: este abono entró con tarjeta (sin descuento)
  await refreshInvoicePaidServer(db, docId);
  await db.from("sales_activity").insert({ company_id: companyId, entity: "invoice", entity_id: docId, actor_name: "Customer",
    message: `${money(applied)} paid online by the customer`, detail: `${inv.number} · ${inv.customer_name} · ${m.label}${extra > 0 ? ` · card price ${money(amount)}` : ""}` });
  await tellOffice(db, companyId, { title: `💳 ${inv.customer_name} paid ${money(amount)}`, body: `Invoice ${inv.number} · ${m.label}`, url, tag: `pay-${s.id}`,
    heading: "Payment received", intro: `${inv.customer_name} paid ${money(amount)} online for invoice ${inv.number}. It's already recorded in BrightPro.`,
    rows: [["Invoice", inv.number], ["Customer", inv.customer_name], ["Applied to invoice", money(applied)], ["Charged", money(amount)], ["Method", m.label], ["Stripe fee", fee > 0 ? money(fee) : ""]], origin });
  return "paid" as const;
}

// El pago con banco no pasó: se avisa (no se había registrado nada en la factura)
export async function failSession(db: SupabaseClient, s: CheckoutSession, accountId: string, origin?: string) {
  const docId = s.metadata?.doc_id, companyId = s.metadata?.company_id;
  if (!docId || !companyId) return;
  const { data: row } = await db.from("stripe_payments").update({ status: "failed", updated_at: new Date().toISOString() })
    .eq("checkout_session_id", s.id).eq("account_id", accountId).eq("status", "processing").select("amount").maybeSingle();
  if (!row) return;
  const { data: inv } = await db.from("sales_docs").select("number, customer_name").eq("id", docId).maybeSingle();
  const amount = money(Number(row.amount));
  await db.from("sales_activity").insert({ company_id: companyId, entity: "invoice", entity_id: docId, actor_name: "Customer",
    message: `Bank payment of ${amount} failed`, detail: `${inv?.number ?? ""} · The bank didn't approve it. The invoice is still unpaid.` });
  await tellOffice(db, companyId, { title: `⚠️ Bank payment of ${amount} failed`, body: `Invoice ${inv?.number ?? ""} · ${inv?.customer_name ?? ""}`, url: `/dashboard/invoices/${docId}`, tag: `pay-${s.id}`,
    heading: "Bank payment failed", intro: `The bank payment from ${inv?.customer_name ?? "the customer"} for invoice ${inv?.number ?? ""} didn't go through. The invoice is still unpaid.`,
    rows: [["Invoice", inv?.number ?? ""], ["Customer", inv?.customer_name ?? ""], ["Amount", amount]], origin });
}

// Reembolso (desde BrightPro o desde el panel de Stripe): baja lo pagado en la factura
export async function syncRefund(db: SupabaseClient, charge: Charge, accountId: string, actor = "Stripe") {
  if (!charge.payment_intent) return null;
  const { data: sp } = await db.from("stripe_payments").select("id, company_id, invoice_id, amount, applied, card_extra, income_id, refunded, sales_payment_id")
    .eq("payment_intent_id", charge.payment_intent).eq("account_id", accountId).maybeSingle();
  if (!sp) return null;
  const refunded = round2(charge.amount_refunded / 100);
  const before = round2(Number(sp.refunded));
  if (refunded <= before) return { refunded, added: 0 };
  const left = round2(Number(sp.amount) - refunded);
  await db.from("stripe_payments").update({ refunded, status: left <= 0 ? "refunded" : "partially_refunded", updated_at: new Date().toISOString() }).eq("id", sp.id);
  // Con precio con tarjeta, el reembolso se reparte en proporción entre la factura y la diferencia
  const total = Number(sp.amount) || 1;
  const keep = Math.max(0, 1 - refunded / total);
  const appliedLeft = round2((sp.applied == null ? total : Number(sp.applied)) * keep);
  if (sp.sales_payment_id) {
    if (left <= 0 || appliedLeft <= 0) await db.from("sales_payments").delete().eq("id", sp.sales_payment_id);
    else await db.from("sales_payments").update({ amount: appliedLeft, notes: `Paid online with Stripe · ${money(refunded)} refunded` }).eq("id", sp.sales_payment_id);
  }
  if (Number(sp.card_extra) > 0 && sp.invoice_id) {
    // Lo abonado con tarjeta baja en la misma proporción del reembolso
    const appliedBefore = round2((sp.applied == null ? total : Number(sp.applied)) * Math.max(0, 1 - before / total));
    await bumpCardPaid(db, sp.invoice_id, round2(Math.max(0, appliedLeft) - appliedBefore));
  }
  if (sp.income_id) {
    const extraLeft = round2(Number(sp.card_extra) * keep);
    if (extraLeft <= 0) await db.from("other_income").delete().eq("id", sp.income_id);
    else await db.from("other_income").update({ amount: extraLeft }).eq("id", sp.income_id);
  }
  if (sp.invoice_id) {
    await refreshInvoicePaidServer(db, sp.invoice_id);
    await db.from("sales_activity").insert({ company_id: sp.company_id, entity: "invoice", entity_id: sp.invoice_id, actor_name: actor,
      message: `Refund of ${money(round2(refunded - before))} sent to the customer`, detail: left <= 0 ? "Full refund" : `${money(left)} of this online payment stays paid` });
  }
  return { refunded, added: round2(refunded - before) };
}

// Paso 10d: suma (o resta) lo abonado con tarjeta en la factura
async function bumpCardPaid(db: SupabaseClient, docId: string, delta: number) {
  if (!delta) return;
  const { data } = await db.from("sales_docs").select("card_paid").eq("id", docId).maybeSingle();
  await db.from("sales_docs").update({ card_paid: Math.max(0, round2(Number(data?.card_paid ?? 0) + delta)) }).eq("id", docId);
}

// Paso 10g: tarifa de Stripe del pago (balance transaction), con unos reintentos cortos
async function feeLater(chargeId: string, accountId: string, tries = 3): Promise<{ fee?: number } | null> {
  for (let i = 0; i < tries; i++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const c = await stripe<Charge>(`/v1/charges/${chargeId}`, { account: accountId, params: { expand: ["balance_transaction"] } }).catch(() => null);
    if (c && typeof c.balance_transaction === "object" && c.balance_transaction) return c.balance_transaction;
  }
  return null;
}

// Paso 10g: completa la tarifa de pagos que quedaron sin ella (se llama al abrir Ajustes → Pagos en línea)
export async function backfillFees(db: SupabaseClient, companyId: string) {
  const { data: rows } = await db.from("stripe_payments").select("id, account_id, charge_id, invoice_id, app_fee, method, last4")
    .eq("company_id", companyId).eq("status", "succeeded").eq("fee", 0).is("expense_id", null).not("charge_id", "is", null).limit(10);
  if (!rows?.length) return;
  const brand = await brandOf(db, companyId);
  for (const r of rows) {
    const bt = await feeLater(r.charge_id as string, r.account_id as string, 1).catch(() => null);
    const fee = round2((bt?.fee ?? 0) / 100);
    if (fee <= 0) continue;
    const { data: inv } = r.invoice_id ? await db.from("sales_docs").select("number, customer_id").eq("id", r.invoice_id).maybeSingle() : { data: null };
    const { data: ex } = await db.from("expenses").insert({
      company_id: companyId, expense_date: dateIn(brand.timezone), category: "Bank & Card Fees", vendor: "Stripe", amount: fee, payment_mode: "Stripe",
      reference: inv?.number ?? null, notes: `Online payment fee for ${inv?.number ?? "invoice"} (card •••• ${r.last4 ?? ""})${Number(r.app_fee) > 0 ? ` · includes BrightPro fee ${money(Number(r.app_fee))}` : ""}`,
      doc_id: r.invoice_id, customer_id: inv?.customer_id ?? null, created_by_name: "BrightPro",
    }).select("id").single();
    await db.from("stripe_payments").update({ fee, expense_id: ex?.id ?? null }).eq("id", r.id);
  }
}

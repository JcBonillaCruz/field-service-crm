import type { SalesDoc, SalesLine } from "@/lib/sales";

// =====================================================================
// Paso 10b/10d · Descuento por pago en efectivo (decisión de Juan, 5 dic 2026)
// En BrightPro la factura guarda el precio de efectivo (lo que la empresa escribe). Si la empresa activa
// "Precio con tarjeta", el CLIENTE ve el precio normal = precio de efectivo + su % (máximo 3%), sin ninguna
// mención de recargo. Si paga con banco, Zelle, cheque o efectivo, se le muestra el DESCUENTO.
// =====================================================================
export const CARD_PCT_MAX = 3;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const cardPct = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.min(Math.max(v, 0), CARD_PCT_MAX) : 0; };
export const cardPrice = (amount: number, pct: number) => r2(amount * (1 + cardPct(pct) / 100));
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Textos del ejemplo en Ajustes
export function cardPriceCopy(lang: string | undefined, balance: number, pct: number) {
  const card = cardPrice(balance, pct), save = r2(card - balance);
  const es = lang === "es";
  return {
    cardLabel: es ? "Precio normal (tarjeta)" : "Regular price (card)",
    cashLabel: es ? "Con banco, Zelle, cheque o efectivo" : "Bank, Zelle, check or cash",
    card, cash: balance, save,
    note: es
      ? `Tu cliente ve ${usd(card)} en la factura. Si paga con banco, Zelle, cheque o efectivo, ve un descuento de ${usd(save)} y paga ${usd(balance)}.`
      : `Your customer sees ${usd(card)} on the invoice. Paying by bank, Zelle, check or cash, they see a ${usd(save)} discount and pay ${usd(balance)}.`,
  };
}
export const cashDiscountLabel = (lang: string | undefined) => (lang === "es" ? "Descuento por pago sin tarjeta" : "Non-card payment discount");

// Vista para el cliente: todos los importes al precio normal (con el % de la tarjeta).
// Los pagos con tarjeta se muestran completos; los de banco/Zelle/cheque/efectivo con su descuento aparte.
export function cardView<D extends SalesDoc, L extends SalesLine>(doc: D, lines: L[], pctIn: number | null | undefined): { doc: D; lines: L[]; f: number; balance: number; cashBalance: number } {
  const pct = doc.kind === "invoice" ? cardPct(pctIn) : 0;
  const baseBal = r2(Number(doc.total) - Number(doc.amount_paid) - Number(doc.written_off));
  if (pct <= 0) return { doc, lines, f: 1, balance: baseBal, cashBalance: baseBal };
  const f = 1 + pct / 100;
  const sc = (n: unknown) => r2((Number(n) || 0) * f);

  // Renglones: precio unitario × f (el importe se ve como cantidad × precio)
  const L2 = lines.map((l) => ({ ...l, rate: sc(l.rate), amount: sc(l.amount), discount: l.discount_type === "flat" ? sc(l.discount) : l.discount }));
  const gross0 = lines.reduce((t, l) => t + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0);
  const gross2 = r2(L2.reduce((t, l) => t + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0));
  const itemDisc0 = r2(gross0 - Number(doc.subtotal));
  const subtotal = itemDisc0 > 0.004 ? sc(doc.subtotal) : gross2;
  const docDisc0 = r2(Number(doc.subtotal) - Number(doc.total) + Number(doc.tax_amount) + Number(doc.surcharge_total ?? 0) + Number(doc.shipping) + Number(doc.adjustment));
  const docDisc = docDisc0 > 0.004 ? sc(docDisc0) : 0;
  const surcharges = (doc.surcharges ?? []).map((x) => ({ ...x, value: x.kind === "flat" ? sc(x.value) : x.value, amount: sc(x.amount) }));
  const surchargeTotal = r2(surcharges.reduce((t, x) => t + (Number(x.amount) || 0), 0));
  const shipping = sc(doc.shipping), adjustment = sc(doc.adjustment);
  // El impuesto absorbe el centavo de redondeo para que todo cuadre con el total
  let total = sc(doc.total);
  let tax = r2(total - subtotal + docDisc - surchargeTotal - shipping - adjustment);
  if (Number(doc.tax_amount) <= 0 || tax < 0) { tax = 0; total = r2(subtotal - docDisc + surchargeTotal + shipping + adjustment); }
  const breakdown = (doc.tax_breakdown ?? []).filter((x) => Number(x.amount) > 0).map((x) => ({ ...x, amount: sc(x.amount) }));
  if (breakdown.length) breakdown[0].amount = r2(breakdown[0].amount + tax - breakdown.reduce((t, x) => t + x.amount, 0));

  // Pagos: con tarjeta se ven completos; los demás con su descuento
  const paid = Number(doc.amount_paid) || 0, off = Number(doc.written_off) || 0;
  const cardBase = Math.min(Number(doc.card_paid) || 0, paid);
  const cashBase = r2(paid - cardBase);
  const amountPaid = r2(sc(cardBase) + cashBase);
  const offView = sc(off);
  const balance = paid === 0 && off === 0 ? total : baseBal <= 0 ? 0 : sc(baseBal);
  const cashDiscount = Math.max(0, r2(total - amountPaid - offView - balance));
  return {
    f, balance, cashBalance: baseBal,
    lines: L2 as L[],
    doc: {
      ...doc, subtotal, discount_value: doc.discount_type === "flat" ? sc(doc.discount_value) : doc.discount_value, tax_amount: tax, tax_breakdown: breakdown.length ? breakdown : doc.tax_breakdown,
      surcharges, surcharge_total: surchargeTotal, shipping, shipping_value: doc.shipping_type === "percent" ? doc.shipping_value : sc(doc.shipping_value), adjustment, total,
      amount_paid: amountPaid, written_off: r2(offView + cashDiscount), cash_discount: cashDiscount,
      deposit_applied: doc.deposit_applied ? Math.min(Number(doc.deposit_applied), amountPaid) : doc.deposit_applied,
    } as D,
  };
}

// Saldo que ve el cliente (para textos de correo y mensajes)
export function shownBalance(d: Pick<SalesDoc, "total" | "amount_paid" | "written_off">, pct: number) {
  const base = r2(Number(d.total) - Number(d.amount_paid) - Number(d.written_off));
  if (cardPct(pct) <= 0) return base;
  const f = 1 + cardPct(pct) / 100;
  return Number(d.amount_paid) === 0 && Number(d.written_off) === 0 ? r2(Number(d.total) * f) : base <= 0 ? 0 : r2(base * f);
}

// Navegador: % que verá el cliente en esta factura (el fijado en la factura o el de la empresa si cobra en línea)
export async function clientCardPct(sb: { from: (t: string) => any }, doc: Pick<SalesDoc, "kind" | "company_id"> & { card_pct?: number | null }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (doc.kind !== "invoice") return 0;
  if (doc.card_pct != null) return cardPct(doc.card_pct);
  const { data } = await sb.from("stripe_accounts").select("charges_enabled, card_pct").eq("company_id", doc.company_id).maybeSingle();
  return data?.charges_enabled ? cardPct(data.card_pct) : 0;
}

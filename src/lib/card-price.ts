// =====================================================================
// Paso 10b · Precio con tarjeta (descuento por pagar con banco, Zelle, cheque o efectivo)
// La factura guarda el precio normal (el de banco/efectivo). Si la empresa lo activa, el precio con tarjeta es
// ese mismo precio + su % (máximo 3%). Se muestra siempre a la vista: nada escondido.
// =====================================================================
export const CARD_PCT_MAX = 3;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const cardPct = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.min(Math.max(v, 0), CARD_PCT_MAX) : 0; };
export const cardPrice = (amount: number, pct: number) => r2(amount * (1 + cardPct(pct) / 100));
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Textos para la factura, el PDF y el correo (mismo mensaje en todos lados)
export function cardPriceCopy(lang: string | undefined, balance: number, pct: number) {
  const card = cardPrice(balance, pct), save = r2(card - balance);
  const es = lang === "es";
  return {
    cardLabel: es ? "Precio con tarjeta" : "Card price",
    cashLabel: es ? "Con banco, Zelle, cheque o efectivo" : "Bank, Zelle, check or cash",
    card, cash: balance, save,
    note: es
      ? `Precio con tarjeta (crédito o débito): ${usd(card)}. Pagando con banco, Zelle, cheque o efectivo el total es ${usd(balance)} (ahorra ${usd(save)}).`
      : `Card price (credit or debit): ${usd(card)}. Pay by bank, Zelle, check or cash and the total is ${usd(balance)} (you save ${usd(save)}).`,
  };
}

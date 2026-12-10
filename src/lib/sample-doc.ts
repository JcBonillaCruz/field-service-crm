import { SalesDoc, SalesLine, today } from "@/lib/sales";

// Cotización / factura de muestra (galería de plantillas y vista previa de "Compañía y marca")
export function sampleDoc(companyId: string, kind: "quote" | "invoice", es: boolean): { sample: SalesDoc; lines: SalesLine[] } {
  const sample: SalesDoc = {
      id: "sample", company_id: companyId, kind, number: kind === "quote" ? "QT-000001" : "INV-000001", customer_name: "Rob & Joe Traders", customer_id: null, emails: [],
      billing_address: { street: "4141 Hacienda Drive", city: "Pleasanton", state: "CA", zip: "94588", country: "US" }, site_address: null, address_id: null,
      reference: null, order_number: "SO-17", doc_date: today(), expiry_date: today(), due_date: today(), payment_terms: "Due on Receipt", salesperson: null, project_name: null,
      subject: null, status: "sent", discount_value: 0, discount_type: "percent", coupon_code: null, tax_name: es ? "Impuesto" : "Sales Tax", tax_rate: 8.25, tax_amount: 52.06,
      shipping: 0, adjustment: 0, adjustment_label: "Adjustment", subtotal: 631, total: 683.06, amount_paid: 0, written_off: 0, notes: es ? "Gracias por su preferencia." : "Thanks for your business.",
      terms: es ? "El pago vence al recibir la factura." : "Payment is due on receipt.", quote_id: null, subscription_id: null, sent_at: null, viewed_at: null, accepted_at: null, declined_at: null, voided_at: null,
      reminders_stopped: false, expected_payment_date: null, share_token: null, share_expires_on: null, created_by_name: null, created_at: today(), updated_at: today(),
    };
  const lines: SalesLine[] = [
      { position: 0, item_id: null, name: es ? "Mantenimiento de A/C" : "AC Tune-Up", description: es ? "Revisión completa, limpieza del serpentín y chequeo del refrigerante" : "Full inspection, coil cleaning and refrigerant check", quantity: 1, unit: es ? "pza" : "each", rate: 149, discount: 0, discount_type: "percent", amount: 149 },
      { position: 1, item_id: null, name: es ? "Cambio de capacitor" : "Capacitor Replacement", description: es ? "Capacitor doble 45/5 MFD" : "45/5 MFD dual run capacitor", quantity: 1, unit: es ? "pza" : "each", rate: 232, discount: 0, discount_type: "percent", amount: 232 },
      { position: 2, item_id: null, name: es ? "Mano de obra" : "Labor", description: es ? "Horas del técnico" : "Technician hours", quantity: 2, unit: "hr", rate: 125, discount: 0, discount_type: "percent", amount: 250 },
    ];
  return { sample, lines };
}

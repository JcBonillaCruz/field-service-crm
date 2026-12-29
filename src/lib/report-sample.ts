import type { SRDoc, SRSection, SRTemplate } from "@/lib/service-report-pdf";
import type { SRShow } from "@/lib/service-report";
import { reportTx } from "@/lib/doc-lang";
import { noBrandNow } from "@/lib/report-pdf";

// =====================================================================
// Paso P.3 · Reporte de muestra: el mismo ejemplo sirve para las miniaturas y para la vista previa en PDF
// (Ajustes de Trabajos → Reporte para el cliente). El ejemplo cambia según el oficio de la compañía.
// =====================================================================
type Two = [string, string]; // [español, inglés]
type Sample = { type: Two; reason: Two; checks: Two[]; items: Two[]; equip: Two; note: Two };
const S: Record<string, Sample> = {
  hvac: { type: ["Mantenimiento de A/C", "A/C tune-up"], reason: ["La casa no enfriaba en la planta alta.", "The upstairs was not cooling."], checks: [["Limpieza del serpentín", "Coil cleaned"], ["Drenaje destapado", "Drain line cleared"], ["Presiones del refrigerante", "Refrigerant pressures"], ["Prueba de enfriamiento", "Cooling test"]], items: [["Mantenimiento completo", "Full tune-up"], ["Capacitor 45/5", "45/5 capacitor"]], equip: ["Condensador de 3 toneladas", "3-ton condenser"], note: ["El sistema quedó enfriando bien.", "The system is cooling well."] },
  plumbing: { type: ["Reparación de fuga", "Leak repair"], reason: ["Fuga debajo del fregadero.", "Leak under the kitchen sink."], checks: [["Llave de paso cerrada", "Shut-off closed"], ["Tubería reemplazada", "Pipe replaced"], ["Prueba de presión", "Pressure test"], ["Área seca y limpia", "Area dry and clean"]], items: [["Reparación de tubería", "Pipe repair"], ["Válvula angular 1/2", "1/2 angle valve"]], equip: ["Calentador de 50 galones", "50 gal water heater"], note: ["No quedó ninguna fuga.", "No leaks remain."] },
  electrical: { type: ["Cambio de contactos", "Outlet replacement"], reason: ["Dos contactos sin corriente en la cocina.", "Two dead outlets in the kitchen."], checks: [["Corriente apagada en el panel", "Power off at the panel"], ["Contactos GFCI instalados", "GFCI outlets installed"], ["Prueba de polaridad", "Polarity test"], ["Panel identificado", "Panel labeled"]], items: [["Instalación de contacto", "Outlet install"], ["Contacto GFCI 20A", "20A GFCI outlet"]], equip: ["Panel de 200 amperes", "200 amp panel"], note: ["Todo quedó con corriente.", "Everything has power."] },
  cleaning: { type: ["Limpieza profunda", "Deep cleaning"], reason: ["Limpieza antes de una mudanza.", "Move-in cleaning."], checks: [["Cocina: estufa y campana", "Kitchen: stove and hood"], ["Cocina: gabinetes", "Kitchen: cabinets"], ["Baño: regadera y espejo", "Bathroom: shower and mirror"], ["Baño: piso", "Bathroom: floor"]], items: [["Limpieza profunda", "Deep cleaning"], ["Interior del horno", "Inside the oven"]], equip: ["", ""], note: ["Dejamos las ventanas abiertas para ventilar.", "We left the windows open to air out."] },
  landscaping: { type: ["Poda de árbol", "Tree trimming"], reason: ["Ramas sobre el techo de la casa.", "Branches over the roof."], checks: [["Área de trabajo asegurada", "Work area secured"], ["Ramas secas retiradas", "Dead limbs removed"], ["Ramas recogidas", "Brush hauled away"], ["Patio soplado y limpio", "Yard blown clean"]], items: [["Poda de encino", "Oak trimming"], ["Abono para árbol", "Tree fertilizer"]], equip: ["Encino de 45 pies", "45 ft oak"], note: ["El árbol del frente quedó sano.", "The front tree is healthy."] },
  pool: { type: ["Servicio semanal", "Weekly service"], reason: ["Servicio de cada semana.", "Weekly visit."], checks: [["Canastas vaciadas", "Baskets emptied"], ["Paredes cepilladas", "Walls brushed"], ["Fondo aspirado", "Floor vacuumed"], ["Químicos balanceados", "Chemicals balanced"]], items: [["Servicio de alberca", "Pool service"], ["Cloro en tabletas", "Chlorine tabs"]], equip: ["Bomba de velocidad variable", "Variable speed pump"], note: ["El agua quedó clara y balanceada.", "The water is clear and balanced."] },
  general: { type: ["Remodelación de baño", "Bathroom remodel"], reason: ["Cambio de piso y regadera.", "New floor and shower."], checks: [["Demolición terminada", "Demolition done"], ["Piso instalado", "Floor installed"], ["Azulejo y lechada", "Tile and grout"], ["Área limpia", "Area clean"]], items: [["Instalación de piso", "Floor installation"], ["Azulejo de porcelana", "Porcelain tile"]], equip: ["Regadera nueva", "New shower"], note: ["La lechada seca en 24 horas.", "Grout dries in 24 hours."] },
};
export const sampleOf = (mod: string | null | undefined) => S[mod ?? ""] ?? S.general;

export type ReportSample = { company: { name: string; lines: string[]; logo: Uint8Array | null }; lang: "en" | "es"; mod: string | null | undefined };

export function reportSampleDoc(o: ReportSample & { template: SRTemplate; brand: string | null; accent?: string | null; show: SRShow; message: string; cleaning: boolean; photos?: Uint8Array[] }): SRDoc {
  const R = reportTx(o.lang), es = o.lang === "es", s = sampleOf(o.mod), i = es ? 0 : 1, sh = o.show;
  const tech = "Carlos M.", by = `${tech} · ${es ? "10:40 a. m." : "10:40 AM"}`;
  const sec: SRSection[] = [];
  if (sh.message) sec.push({ kind: "message", title: es ? "Mensaje" : "Message", text: o.message.trim() || (es ? "Gracias por confiar en nosotros." : "Thank you for trusting us with your home.") });
  if (sh.reason) sec.push({ kind: "text", title: R.reason, text: s.reason[i] });
  if (sh.arrival && o.cleaning) sec.push({ kind: "arrival", title: es ? "Revisión al llegar" : "Arrival check", ok: true, status: es ? "Todo bien al llegar" : "Everything looked good on arrival", byLine: by, items: [] });
  if (sh.checklist) {
    const items = s.checks.map((c) => ({ label: c[i], done: true, who: sh.checklistWho ? by : undefined }));
    sec.push({ kind: "checklist", title: "Checklist", summary: es ? "4 de 4 listos" : "4 of 4 done", groups: [{ room: "General", count: "4/4", items }] });
  }
  if (sh.items) sec.push({ kind: "table", title: R.items, columns: [{ label: R.desc, width: 4 }, { label: R.kind, width: 1.2 }, { label: R.qty, width: 0.7, align: "right" }], rows: s.items.map((x, n) => ({ cells: [x[i], n && !o.cleaning ? R.material : R.service, "1"] })) });
  if (sh.equipment && !o.cleaning && o.mod !== "landscaping") sec.push({ kind: "table", title: R.equipment, columns: [{ label: R.equip, width: 2 }, { label: R.model, width: 1.6 }, { label: R.serial, width: 1.6 }], rows: [{ cells: [s.equip[i], "XR-3040", "A1204587"] }] });
  if (sh.notes) sec.push({ kind: "notes", title: es ? "Notas" : "Notes", items: [{ text: s.note[i], byLine: by }] });
  if (sh.final && o.cleaning) sec.push({ kind: "final", title: es ? "Revisión final" : "Final check", byLine: by });
  if (sh.photos && o.photos?.length) sec.push({ kind: "photos", title: R.photos, items: o.photos.map((jpg, n) => ({ jpg, caption: n % 2 ? R.photo.after : R.photo.before })) });
  return {
    template: o.template, brand: o.brand, accent: o.accent, lang: o.lang, title: R.title, noBrand: noBrandNow(), company: o.company,
    headline: { customer: "Maria Lopez", address: "1420 Maple Street, Plano, TX 75074", number: R.jobNo("JOB-000123") },
    facts: [{ label: R.serviceDate, value: es ? "27 dic 2026" : "Dec 27, 2026" }, { label: R.tech, value: tech }, { label: R.type, value: s.type[i] }],
    sections: sec, thanks: R.thanks(o.company.name), footer: `${R.title} · ${R.jobNo("JOB-000123")}`, fileName: "sample.pdf",
  };
}

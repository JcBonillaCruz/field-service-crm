// =====================================================================
// Paso C.1 · Módulo Construcción — plantillas de etapas y de pagos
// Una plantilla = nombre + tipo + días normales + etapas (qué incluye / no incluye / quién / días / % de avance)
// + calendario de pagos (cada pago: % y cuándo se libera: al firmar o al terminar una etapa).
// Al cotizar (Paso C.4) se copia la plantilla y se cambia lo que se quiera en esa cotización.
// =====================================================================

export const TEMPLATE_KINDS = ["construction", "remodeling", "painting", "cabinets", "roofing", "flooring", "other"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export const WHO = ["us", "sub", "owner", "tbd", "allowance"] as const;
export type Who = (typeof WHO)[number];

// Quién la hace = ícono + texto de color (peso 700), nunca pastillas que parezcan botón
export const WHO_STYLE: Record<Who, { color: string; icon: string }> = {
  us: { color: "#0b6b62", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  sub: { color: "#4338ca", icon: "M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2" },
  owner: { color: "#6d28d9", icon: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  tbd: { color: "#64748b", icon: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" },
  allowance: { color: "#c2410c", icon: "M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z" },
};

export type TemplateStage = { id: string; name: string; includes: string; excludes: string; who: Who; days: number; weight: number };
export type TemplatePayment = { id: string; percent: number; trigger: "sign" | "stage"; stage_id: string | null };
export type StageTemplate = {
  id: string; company_id: string; name: string; kind: TemplateKind; normal_days: number;
  stages: TemplateStage[]; payments: TemplatePayment[]; position: number; updated_at: string;
};

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n: number) => Math.round(n * 100) / 100;

// Limpia lo que viene de la base (jsonb) para que la pantalla nunca truene
export function normalizeTemplate(r: Record<string, unknown>): StageTemplate {
  const stages = (Array.isArray(r.stages) ? r.stages : []).map((s: Record<string, unknown>) => ({
    id: String(s.id || newId()), name: String(s.name ?? ""), includes: String(s.includes ?? ""), excludes: String(s.excludes ?? ""),
    who: (WHO as readonly string[]).includes(String(s.who)) ? (s.who as Who) : "us", days: Math.max(0, Math.round(num(s.days))), weight: Math.max(0, num(s.weight)),
  }));
  const ids = new Set(stages.map((s) => s.id));
  const payments = (Array.isArray(r.payments) ? r.payments : []).map((p: Record<string, unknown>) => {
    const sid = p.stage_id ? String(p.stage_id) : null;
    const trig = p.trigger === "stage" && sid && ids.has(sid) ? "stage" : "sign";
    return { id: String(p.id || newId()), percent: Math.max(0, num(p.percent)), trigger: trig as "sign" | "stage", stage_id: trig === "stage" ? sid : null };
  });
  return {
    id: String(r.id), company_id: String(r.company_id), name: String(r.name ?? ""),
    kind: (TEMPLATE_KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as TemplateKind) : "other",
    normal_days: Math.max(0, Math.round(num(r.normal_days))), stages, payments, position: num(r.position), updated_at: String(r.updated_at ?? ""),
  };
}

export const weightTotal = (s: TemplateStage[]) => round2(s.reduce((a, x) => a + num(x.weight), 0));
export const payTotal = (p: TemplatePayment[]) => round2(p.reduce((a, x) => a + num(x.percent), 0));
export const daysTotal = (s: TemplateStage[]) => s.reduce((a, x) => a + Math.max(0, Math.round(num(x.days))), 0);

// Reparte el 100% en partes iguales (lo que sobra va a la última) — para "Repartir parejo"
export function evenSplit(n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor((100 / n) * 100) / 100;
  const out = Array(n).fill(base);
  out[n - 1] = round2(100 - base * (n - 1));
  return out;
}

// ---------------------------------------------------------------------
// Plantillas para empezar (la compañía las cambia como quiera)
// ---------------------------------------------------------------------
type SeedStage = [name: string, includes: string, excludes: string, who: Who, days: number, weight: number];
type SeedPay = [percent: number, afterStage: number | null]; // null = al firmar · n = al terminar la etapa n (1…)
type Seed = { name: string; kind: TemplateKind; stages: SeedStage[]; pays: SeedPay[] };

const SEEDS: Record<"en" | "es", Seed[]> = {
  es: [
    { name: "Construcción completa", kind: "construction", stages: [
      ["Planos y permisos", "Planos, ingeniería y permisos de la ciudad", "Cambios grandes al plano ya aprobado", "us", 10, 2],
      ["Preparación del terreno", "Limpiar, emparejar y acceso para la obra", "Quitar árboles grandes", "sub", 4, 2],
      ["Trazo y topografía", "Marcar esquinas y niveles de la casa", "", "sub", 1, 1],
      ["Plomería bajo losa", "Drenajes y líneas antes del colado", "", "sub", 3, 3],
      ["Cimentación", "Excavación, cimbra, acero y colado de la losa", "Pruebas de suelo especiales", "sub", 7, 8],
      ["Estructura (framing)", "Paredes, techos, escaleras y sheathing", "", "sub", 12, 11],
      ["Techo", "Felt, teja o lámina y tapajuntas", "", "sub", 5, 6],
      ["Ventanas y puertas exteriores", "Instalar y sellar ventanas y puertas", "", "us", 3, 4],
      ["Plomería (rough-in)", "Líneas de agua, drenajes y ventilas", "", "sub", 4, 4],
      ["Eléctrico (rough-in)", "Cajas, cableado y panel", "", "sub", 4, 4],
      ["HVAC (rough-in)", "Ductos, líneas y ventilación", "", "sub", 4, 4],
      ["Inspecciones de rough-in", "Inspección de la ciudad de estructura, plomería, eléctrico y HVAC", "", "us", 2, 1],
      ["Aislamiento", "Paredes exteriores y ático", "Spray foam (aparte)", "sub", 2, 2],
      ["Drywall", "Colgar hojas en paredes y techos", "", "sub", 5, 5],
      ["Textura", "Cinta, esquinas y textura", "Texturas especiales", "sub", 3, 2],
      ["Fachada", "Siding, ladrillo o stucco", "", "sub", 8, 5],
      ["Carpintería y puertas interiores", "Puertas, zoclo, molduras y closets", "Chapas y herrajes", "us", 5, 4],
      ["Gabinetes y cubiertas", "Gabinetes, cubiertas y backsplash", "Electrodomésticos", "us", 6, 6],
      ["Pintura interior", "Primer y pintura de paredes, techos y molduras", "", "us", 5, 3],
      ["Pisos", "Piso de toda la casa", "Piso escogido por el dueño (allowance)", "allowance", 5, 4],
      ["Loseta", "Baños, regaderas y backsplash", "", "sub", 5, 3],
      ["Plomería final", "Llaves, inodoros, calentador", "", "sub", 2, 2],
      ["Eléctrico final", "Lámparas, contactos y apagadores", "Lámparas especiales (allowance)", "sub", 2, 2],
      ["HVAC final y arranque", "Equipos, termostato y prueba", "", "sub", 2, 2],
      ["Pintura exterior y canaletas", "Pintura de fachada, molduras y canaletas", "", "us", 3, 2],
      ["Entrada y banquetas", "Concreto de entrada, banquetas y patio", "", "sub", 4, 3],
      ["Nivelación y jardín", "Nivelación final, pasto y plantas", "Riego (aparte)", "sub", 4, 2],
      ["Inspección final y certificado", "Inspección final y certificado de ocupación", "", "us", 2, 1],
      ["Revisión final (punch list)", "Recorrido con el cliente y correcciones", "", "us", 2, 1],
      ["Limpieza final", "Dumpster y limpieza para mudanza", "", "sub", 1, 1],
    ], pays: [[10, null], [15, 5], [20, 8], [20, 15], [20, 21], [15, 30]] },
    { name: "Remodelación completa", kind: "remodeling", stages: [
      ["Protección", "Cubrir pisos y áreas que no se tocan", "Áreas fuera del trabajo", "us", 1, 2],
      ["Demolición / estructura", "Quitar lo viejo · paredes, techos, puertas", "Cambios de estructura del edificio", "us", 4, 12],
      ["Plomería, HVAC y eléctrico", "Líneas nuevas, salidas, equipos", "Permisos de la ciudad (aparte)", "sub", 5, 15],
      ["Aislamiento", "Paredes exteriores y techo", "Spray foam si lo pone el dueño", "owner", 2, 3],
      ["Drywall", "Hojas de ½″ en paredes y techos", "", "sub", 3, 10],
      ["Textura", "Cinta, esquinas y textura", "Texturas especiales", "sub", 2, 6],
      ["Carpintería", "Puertas, zoclo, closets, repisas", "Chapas y herrajes", "us", 3, 8],
      ["Gabinetes y cubiertas", "Gabinetes, cubierta, backsplash", "Electrodomésticos", "us", 6, 18],
      ["Pisos y ducha", "Piso, base de ducha, puerta de vidrio", "Loseta si la pone el dueño", "us", 5, 12],
      ["Pintura", "Primer y pintura de techos, paredes, puertas", "Murales o papel tapiz", "us", 4, 8],
      ["Revisión final (punch list)", "Recorrido con el cliente y correcciones", "", "us", 1, 4],
      ["Limpieza final", "Dumpster y limpieza para mudanza", "", "sub", 1, 2],
    ], pays: [[30, null], [30, 7], [30, 10], [10, 12]] },
    { name: "Cocina", kind: "remodeling", stages: [
      ["Protección y demolición", "Cubrir áreas y quitar gabinetes y cubiertas viejas", "", "us", 2, 10],
      ["Plomería y eléctrico", "Mover salidas, líneas nuevas", "Permisos (aparte)", "sub", 3, 15],
      ["Drywall y textura", "Reparar paredes y techo", "", "sub", 2, 10],
      ["Gabinetes", "Instalar gabinetes y herrajes", "", "us", 4, 25],
      ["Cubiertas y backsplash", "Cubierta, fregadero y backsplash", "Electrodomésticos", "allowance", 3, 20],
      ["Pintura", "Paredes, techo y molduras", "", "us", 2, 10],
      ["Revisión final y limpieza", "Recorrido con el cliente, correcciones y limpieza", "", "us", 1, 10],
    ], pays: [[40, null], [30, 4], [30, 7]] },
    { name: "Baño", kind: "remodeling", stages: [
      ["Protección y demolición", "Quitar tina/ducha, piso y vanity", "", "us", 2, 12],
      ["Plomería", "Líneas, drenaje y válvula de ducha", "Permisos (aparte)", "sub", 2, 18],
      ["Base de ducha e impermeabilización", "Base, membrana y cemento board", "", "us", 2, 15],
      ["Loseta", "Paredes de ducha y piso", "Loseta si la escoge el dueño", "allowance", 4, 25],
      ["Vanity y accesorios", "Vanity, espejo, llaves y accesorios", "", "us", 2, 15],
      ["Pintura", "Paredes y techo", "", "us", 1, 8],
      ["Revisión final y limpieza", "Recorrido con el cliente y limpieza", "", "us", 1, 7],
    ], pays: [[40, null], [30, 4], [30, 7]] },
    { name: "Pintura interior", kind: "painting", stages: [
      ["Preparación", "Mover muebles, cubrir pisos y tapar", "", "us", 1, 15],
      ["Reparaciones", "Resanar hoyos y grietas, lijar", "Reparaciones grandes de drywall", "us", 1, 20],
      ["Primer", "Primer donde haga falta", "", "us", 1, 15],
      ["Pintura", "Dos manos en paredes, techos y molduras", "Murales o papel tapiz", "us", 3, 40],
      ["Revisión final y limpieza", "Retoques con el cliente y limpieza", "", "us", 1, 10],
    ], pays: [[50, null], [50, 5]] },
    { name: "Pintura exterior", kind: "painting", stages: [
      ["Lavado a presión", "Lavar paredes, aleros y molduras", "", "us", 1, 10],
      ["Raspado y reparaciones", "Raspar pintura suelta, resanar madera", "Cambio de madera podrida", "us", 2, 20],
      ["Calafateo y primer", "Sellar uniones y primer en madera", "", "us", 1, 15],
      ["Pintura", "Dos manos en paredes, molduras y puertas", "", "us", 3, 40],
      ["Detalles", "Ventanas, rejas y retoques", "", "us", 1, 10],
      ["Revisión final y limpieza", "Recorrido con el cliente y limpieza", "", "us", 1, 5],
    ], pays: [[50, null], [50, 6]] },
    { name: "Gabinetes a la medida", kind: "cabinets", stages: [
      ["Medidas y diseño", "Medir el lugar y aprobar el diseño", "", "us", 3, 10],
      ["Fabricación", "Cortar, armar y lijar en el taller", "", "us", 10, 40],
      ["Acabado", "Pintura o tinte y barniz", "", "us", 4, 15],
      ["Entrega e instalación", "Llevar, nivelar e instalar", "Cubiertas", "us", 3, 20],
      ["Herrajes y ajustes", "Jaladeras, bisagras y ajustes de puertas", "Herrajes especiales", "allowance", 1, 10],
      ["Revisión final", "Recorrido con el cliente y correcciones", "", "us", 1, 5],
    ], pays: [[50, null], [40, 3], [10, 6]] },
  ],
  en: [
    { name: "Full construction", kind: "construction", stages: [
      ["Plans & permits", "Plans, engineering and city permits", "Major changes to approved plans", "us", 10, 2],
      ["Site prep", "Clear, level and site access", "Removing large trees", "sub", 4, 2],
      ["Survey & layout", "Mark corners and house levels", "", "sub", 1, 1],
      ["Under-slab plumbing", "Drains and lines before the pour", "", "sub", 3, 3],
      ["Foundation", "Excavation, forms, rebar and slab pour", "Special soil tests", "sub", 7, 8],
      ["Framing", "Walls, roof framing, stairs and sheathing", "", "sub", 12, 11],
      ["Roofing", "Felt, shingles or metal and flashing", "", "sub", 5, 6],
      ["Windows & exterior doors", "Install and seal windows and doors", "", "us", 3, 4],
      ["Plumbing rough-in", "Water lines, drains and vents", "", "sub", 4, 4],
      ["Electrical rough-in", "Boxes, wiring and panel", "", "sub", 4, 4],
      ["HVAC rough-in", "Ducts, lines and ventilation", "", "sub", 4, 4],
      ["Rough-in inspections", "City inspection of framing, plumbing, electrical and HVAC", "", "us", 2, 1],
      ["Insulation", "Exterior walls and attic", "Spray foam (separate)", "sub", 2, 2],
      ["Drywall", "Hang sheets on walls and ceilings", "", "sub", 5, 5],
      ["Texture", "Tape, corners and texture", "Special textures", "sub", 3, 2],
      ["Exterior finish", "Siding, brick or stucco", "", "sub", 8, 5],
      ["Trim & interior doors", "Doors, baseboards, trim and closets", "Locks and hardware", "us", 5, 4],
      ["Cabinets & countertops", "Cabinets, countertops and backsplash", "Appliances", "us", 6, 6],
      ["Interior painting", "Primer and paint on walls, ceilings and trim", "", "us", 5, 3],
      ["Flooring", "Flooring for the whole house", "Flooring chosen by the owner (allowance)", "allowance", 5, 4],
      ["Tile", "Bathrooms, showers and backsplash", "", "sub", 5, 3],
      ["Plumbing finish", "Faucets, toilets, water heater", "", "sub", 2, 2],
      ["Electrical finish", "Light fixtures, outlets and switches", "Special fixtures (allowance)", "sub", 2, 2],
      ["HVAC finish & start-up", "Equipment, thermostat and testing", "", "sub", 2, 2],
      ["Exterior paint & gutters", "Exterior paint, trim and gutters", "", "us", 3, 2],
      ["Driveway & flatwork", "Driveway, sidewalks and patio concrete", "", "sub", 4, 3],
      ["Grading & landscaping", "Final grading, sod and plants", "Irrigation (separate)", "sub", 4, 2],
      ["Final inspection & CO", "Final inspection and certificate of occupancy", "", "us", 2, 1],
      ["Final walkthrough (punch list)", "Walkthrough with the customer and fixes", "", "us", 2, 1],
      ["Final cleanup", "Dumpster and move-in cleaning", "", "sub", 1, 1],
    ], pays: [[10, null], [15, 5], [20, 8], [20, 15], [20, 21], [15, 30]] },
    { name: "Full remodel", kind: "remodeling", stages: [
      ["Protection", "Cover floors and areas not being worked on", "Areas outside the scope", "us", 1, 2],
      ["Demolition / framing", "Remove old finishes · walls, ceilings, doors", "Structural changes to the building", "us", 4, 12],
      ["Plumbing, HVAC & electrical", "New lines, outlets, equipment", "City permits (separate)", "sub", 5, 15],
      ["Insulation", "Exterior walls and attic", "Spray foam if the owner provides it", "owner", 2, 3],
      ["Drywall", "½″ sheets on walls and ceilings", "", "sub", 3, 10],
      ["Texture", "Tape, corners and texture", "Special textures", "sub", 2, 6],
      ["Trim carpentry", "Doors, baseboards, closets, shelving", "Locks and hardware", "us", 3, 8],
      ["Cabinets & countertops", "Cabinets, countertop, backsplash", "Appliances", "us", 6, 18],
      ["Flooring & shower", "Flooring, shower pan, glass door", "Tile if the owner provides it", "us", 5, 12],
      ["Painting", "Primer and paint on ceilings, walls, doors", "Murals or wallpaper", "us", 4, 8],
      ["Final walkthrough (punch list)", "Walkthrough with the customer and fixes", "", "us", 1, 4],
      ["Final cleanup", "Dumpster and move-in cleaning", "", "sub", 1, 2],
    ], pays: [[30, null], [30, 7], [30, 10], [10, 12]] },
    { name: "Kitchen", kind: "remodeling", stages: [
      ["Protection & demolition", "Cover areas and remove old cabinets and countertops", "", "us", 2, 10],
      ["Plumbing & electrical", "Relocate outlets, new lines", "Permits (separate)", "sub", 3, 15],
      ["Drywall & texture", "Repair walls and ceiling", "", "sub", 2, 10],
      ["Cabinets", "Install cabinets and hardware", "", "us", 4, 25],
      ["Countertops & backsplash", "Countertop, sink and backsplash", "Appliances", "allowance", 3, 20],
      ["Painting", "Walls, ceiling and trim", "", "us", 2, 10],
      ["Final walkthrough & cleanup", "Walkthrough with the customer, fixes and cleanup", "", "us", 1, 10],
    ], pays: [[40, null], [30, 4], [30, 7]] },
    { name: "Bathroom", kind: "remodeling", stages: [
      ["Protection & demolition", "Remove tub/shower, flooring and vanity", "", "us", 2, 12],
      ["Plumbing", "Supply lines, drain and shower valve", "Permits (separate)", "sub", 2, 18],
      ["Shower pan & waterproofing", "Pan, membrane and cement board", "", "us", 2, 15],
      ["Tile", "Shower walls and floor", "Tile if chosen by the owner", "allowance", 4, 25],
      ["Vanity & fixtures", "Vanity, mirror, faucets and accessories", "", "us", 2, 15],
      ["Painting", "Walls and ceiling", "", "us", 1, 8],
      ["Final walkthrough & cleanup", "Walkthrough with the customer and cleanup", "", "us", 1, 7],
    ], pays: [[40, null], [30, 4], [30, 7]] },
    { name: "Interior painting", kind: "painting", stages: [
      ["Prep", "Move furniture, cover floors and mask", "", "us", 1, 15],
      ["Repairs", "Patch holes and cracks, sand", "Major drywall repairs", "us", 1, 20],
      ["Primer", "Primer where needed", "", "us", 1, 15],
      ["Painting", "Two coats on walls, ceilings and trim", "Murals or wallpaper", "us", 3, 40],
      ["Final walkthrough & cleanup", "Touch-ups with the customer and cleanup", "", "us", 1, 10],
    ], pays: [[50, null], [50, 5]] },
    { name: "Exterior painting", kind: "painting", stages: [
      ["Pressure washing", "Wash walls, eaves and trim", "", "us", 1, 10],
      ["Scraping & repairs", "Scrape loose paint, patch wood", "Replacing rotten wood", "us", 2, 20],
      ["Caulk & primer", "Seal joints and prime wood", "", "us", 1, 15],
      ["Painting", "Two coats on walls, trim and doors", "", "us", 3, 40],
      ["Details", "Windows, railings and touch-ups", "", "us", 1, 10],
      ["Final walkthrough & cleanup", "Walkthrough with the customer and cleanup", "", "us", 1, 5],
    ], pays: [[50, null], [50, 6]] },
    { name: "Custom cabinets", kind: "cabinets", stages: [
      ["Measure & design", "Measure the space and approve the design", "", "us", 3, 10],
      ["Fabrication", "Cut, assemble and sand in the shop", "", "us", 10, 40],
      ["Finish", "Paint or stain and clear coat", "", "us", 4, 15],
      ["Delivery & install", "Deliver, level and install", "Countertops", "us", 3, 20],
      ["Hardware & adjustments", "Pulls, hinges and door adjustments", "Special hardware", "allowance", 1, 10],
      ["Final walkthrough", "Walkthrough with the customer and fixes", "", "us", 1, 5],
    ], pays: [[50, null], [40, 3], [10, 6]] },
  ],
};

export function starterTemplates(locale: string) {
  const list = SEEDS[locale === "es" ? "es" : "en"];
  return list.map((s, i) => {
    const stages: TemplateStage[] = s.stages.map(([name, includes, excludes, who, days, weight]) => ({ id: newId(), name, includes, excludes, who, days, weight }));
    const payments: TemplatePayment[] = s.pays.map(([percent, after]) => ({
      id: newId(), percent, trigger: after ? "stage" : "sign", stage_id: after ? stages[after - 1]?.id ?? null : null,
    }));
    return { name: s.name, kind: s.kind, normal_days: daysTotal(stages), stages, payments, position: i };
  });
}

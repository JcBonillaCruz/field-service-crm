import { noBrandNow } from "@/lib/report-pdf";
import { createClient } from "@/lib/supabase/client";
import { addressLine, SiteAddress } from "@/lib/jobs";
import { DRAIN_PROBLEMS, OFFICE_NOTE, FormData, FormDef, FormKind, readSignature, FormTx, displayValue, formTitle, localizeSections, readFindings, readMedia, visibleSections } from "@/lib/job-forms";
import { DocLang, docLangOf, reportTx } from "@/lib/doc-lang";
import { type ReportPool, type ReportTrade, tradeSections } from "@/lib/report-trade";
import { signJobFiles } from "@/lib/job-storage";
import { pdfFileName } from "@/lib/report-pdf";
import { SRDoc, SRSection, SRTemplate, SR_TEMPLATES, buildServiceReportPdf } from "@/lib/service-report-pdf";

// =====================================================================
// Reporte de servicio para el cliente (Paso 5.13 → rehecho en el Paso 7.5b)
// La oficina elige qué va: revisión al llegar, checklist por cuarto (con quién y a qué hora), formularios,
// servicios y materiales (SIN precios), equipos, notas del colaborador, revisión final, firma del cliente,
// las fotos una por una y un mensaje propio. Tres plantillas. Lo elegido se guarda en el historial del trabajo.
// Nunca lleva precios, costos, ganancias ni notas de la oficina.
// =====================================================================
export const MAX_REPORT_PHOTOS = 24;
export type SRShow = { reason: boolean; trade: boolean; arrival: boolean; checklist: boolean; checklistWho: boolean; forms: boolean; items: boolean; equipment: boolean; notes: boolean; final: boolean; signature: boolean; photos: boolean; message: boolean };
export type SROptions = { template: SRTemplate; brand: string | null; accent?: string | null; show: SRShow; photoPaths: string[] | null; noteIds: string[] | null; message: string };
const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
export const defaultSROptions = (): SROptions => ({
  template: "classic", brand: null,
  show: { reason: true, trade: true, arrival: true, checklist: true, checklistWho: true, forms: true, items: true, equipment: true, notes: false, final: true, signature: true, photos: true, message: false },
  photoPaths: null, noteIds: null, message: "",
});
export function normalizeSROptions(o: Partial<SROptions> | null | undefined): SROptions {
  const d = defaultSROptions();
  if (!o) return d;
  return { template: SR_TEMPLATES.includes(o.template as SRTemplate) ? (o.template as SRTemplate) : d.template, brand: isHex(o.brand) ? o.brand : null, accent: isHex(o.accent) ? o.accent : null,
    show: { ...d.show, ...(o.show ?? {}) }, photoPaths: Array.isArray(o.photoPaths) ? o.photoPaths : null,
    noteIds: Array.isArray(o.noteIds) ? o.noteIds : null, message: typeof o.message === "string" ? o.message : "" };
}

type Raw = {
  job: { id: string; company_id: string; number: string; title: string | null; description: string | null; customer_name: string; site_address: SiteAddress; finished_at: string | null; completed_at: string | null; started_at: string | null };
  type: { name: string } | null;
  visits: { visit_no: number; starts_at: string | null; started_at: string | null; finished_at: string | null; techs: { name: string }[] }[];
  lines: { name: string; description: string | null; quantity: number; unit: string | null; kind: string }[];
  parts: { name: string; qty: number }[];
  checklist: { id: string; label: string; is_required: boolean; done: boolean; done_by_name: string | null; done_at: string | null }[];
  forms: { kind: FormKind; def?: FormDef | null; data: Record<string, unknown>; submitted_by_name: string | null; submitted_at: string | null }[];
  photos: { id: string; path: string; kind: string; caption: string | null; created_at: string; uploaded_by_name?: string | null; file_type?: string | null; marked_path?: string | null }[];
  equipment: { kind: string; brand: string | null; model: string | null; serial: string | null; location_note: string | null; is_active: boolean }[];
  events: { id: string; kind: string; message: string; detail: string | null; actor_name: string | null; created_at: string }[];
};
type Clean = { enabled: boolean; review?: { arrival_status: "ok" | "issues" | null; arrival_at: string | null; arrival_by_name: string | null; final_at: string | null; final_by_name: string | null; final_note: string | null; sign_name: string | null; sign_path: string | null; sign_at: string | null } | null;
  issues?: { id: string; area: string; note: string; photos: string[]; created_by_name: string | null; created_at: string }[] };

// Todo lo necesario para armar el reporte las veces que haga falta (las fotos se convierten una sola vez)
export type ReportSource = {
  trade?: ReportTrade; // Paso M.3h: alberca o árboles
  raw: Raw; clean: Clean; companyName: string; companyLines: string[]; logo: Uint8Array | null; custLang: DocLang;
  brandColor: string | null; // color de marca de la empresa (el mismo de cotizaciones y facturas, si lo eligió)
  photos: { path: string; kind: string; caption: string | null; created_at: string; by: string | null; marked: boolean }[];
  notes: { id: string; text: string; by: string | null; at: string }[];
  urls: Record<string, string>; jpgs: Map<string, Uint8Array | null>;
};

const tag = (lang: DocLang) => (lang === "es" ? "es-US" : "en-US");
const day = (iso: string | null | undefined, lang: DocLang) => (iso ? new Date(iso).toLocaleDateString(tag(lang), { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "");
const clock = (iso: string | null | undefined, lang: DocLang) => (iso ? new Date(iso).toLocaleTimeString(tag(lang), { hour: "numeric", minute: "2-digit" }) : "");
const stamp = (iso: string | null | undefined, lang: DocLang) => (iso ? new Date(iso).toLocaleString(tag(lang), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const isImage = (path: string) => /\.(webp|jpe?g|png)$/i.test(path);

const X = {
  en: { arrival: "Arrival check", arrivalOk: "Everything was in good condition on arrival", arrivalIssues: (n: number) => `${n} ${n === 1 ? "detail" : "details"} found on arrival`,
    checklist: "Cleaning checklist", checklistAny: "Checklist", done: (a: number, b: number) => `${a} of ${b} done`, general: "General", notes: "Notes from our team",
    final: "Final check", finalBy: (n: string, w: string) => `Approved by ${n} · ${w}`, signature: "Customer signature", signedOn: (w: string) => `Signed on ${w}`,
    message: "A message for you", attended: "Attended by", duration: "Time on site", by: (n: string, w: string) => [n, w].filter(Boolean).join(" · "),
    min: (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${m} min`) },
  es: { arrival: "Revisión al llegar", arrivalOk: "Todo estaba en buen estado al llegar", arrivalIssues: (n: number) => `${n} ${n === 1 ? "detalle encontrado" : "detalles encontrados"} al llegar`,
    checklist: "Checklist de limpieza", checklistAny: "Lista de trabajo", done: (a: number, b: number) => `${a} de ${b} listos`, general: "General", notes: "Notas de nuestro equipo",
    final: "Revisión final", finalBy: (n: string, w: string) => `Aprobada por ${n} · ${w}`, signature: "Firma del cliente", signedOn: (w: string) => `Firmado el ${w}`,
    message: "Un mensaje para usted", attended: "Atendió", duration: "Tiempo en el lugar", by: (n: string, w: string) => [n, w].filter(Boolean).join(" · "),
    min: (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${m} min`) },
};
const AREA: Record<DocLang, Record<string, string>> = {
  en: { kitchen: "Kitchen", bathroom: "Bathroom", bedroom: "Bedroom", living: "Living room", floors: "Floors", entrance: "Entrance / outside", other: "Other" },
  es: { kitchen: "Cocina", bathroom: "Baño", bedroom: "Recámara", living: "Sala", floors: "Pisos", entrance: "Entrada / afuera", other: "Otro" },
};

async function customerLangOfJob(jobId: string): Promise<DocLang> {
  const sb = createClient();
  const { data: j } = await sb.from("jobs").select("customer_id").eq("id", jobId).maybeSingle();
  if (!j?.customer_id) return "en";
  const { data: c } = await sb.from("customers").select("language").eq("id", j.customer_id).maybeSingle();
  return docLangOf((c as { language?: string | null } | null)?.language);
}
async function formTxFor(lang: DocLang): Promise<{ tx?: FormTx; title: (k: FormKind) => string }> {
  if (lang !== "es") return { title: formTitle };
  const [{ createTranslator }, msgs] = await Promise.all([import("next-intl"), import("@/messages/es.json")]);
  const t = createTranslator({ locale: "es", messages: (msgs as { default?: unknown }).default as never ?? msgs as never });
  const has = (k: string) => (t as unknown as { has: (k: string) => boolean }).has(k);
  const pick = (k: string, fb: string) => (has(k) ? String((t as unknown as (k: string) => string)(k)) : fb);
  const tx: FormTx = {
    section: (_k, sec) => pick(`forms.sec.${sec.id}`, sec.title),
    label: (k, f) => pick(`forms.f.${k}.${f.key}`, f.label),
    option: (k, f, o) => pick(`forms.o.${k}.${f.key}.${o.value}`, o.label),
    placeholder: (k, f) => f.placeholder,
    words: { orMore: "o más", orLess: "o menos" }, attention: "", outOfRange: () => "", above: () => "", capOff: () => "", deltaT: "", tempRise: "",
  };
  return { tx, title: (k) => pick(`forms.title.${k}`, formTitle(k)) };
}

export async function jobOfInvoice(invoiceId: string): Promise<{ id: string; number: string } | null> {
  const { data } = await createClient().from("jobs").select("id, number").eq("invoice_id", invoiceId).is("cancelled_at", null).limit(1);
  return ((data ?? [])[0] as { id: string; number: string } | undefined) ?? null;
}

// Foto (WebP/PNG/JPG) → JPG de máximo `max` px, que es lo que el PDF sabe guardar
async function toJpg(url: string, max = 1000): Promise<Uint8Array | null> {
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d"); if (!g) return null;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const out: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.72));
    return out ? new Uint8Array(await out.arrayBuffer()) : null;
  } catch { return null; }
}
export async function logoBytes(companyId: string): Promise<Uint8Array | null> {
  try {
    const { companyLogoPng } = await import("@/lib/count-pdf");
    const png = await companyLogoPng(companyId);
    if (!png) return null;
    const b = atob(png.split(",")[1] ?? ""); const a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  } catch { return null; }
}

// Alberca: la última visita guardada de cada alberca en este trabajo. Árboles: los de este trabajo. Si algo falla, el reporte sale sin eso.
async function loadTrade(jobId: string, companyId: string): Promise<ReportTrade> {
  const sb = createClient();
  const [pv, st, tr] = await Promise.all([
    sb.from("pool_visits").select("pool_id, readings, doses, tasks, done_at, pool:pools(name, water)").eq("job_id", jobId).order("done_at", { ascending: false }).limit(20),
    sb.from("pool_settings").select("ranges").eq("company_id", companyId).maybeSingle(),
    sb.rpc("tree_job_page", { p_job: jobId }),
  ]);
  const seen = new Set<string>(), pools: ReportPool[] = [];
  for (const v of (pv.data ?? []) as unknown as (Omit<ReportPool, "name" | "water" | "settings"> & { pool_id: string; pool: { name: string | null; water: ReportPool["water"] } | null })[]) {
    if (seen.has(v.pool_id)) continue;
    seen.add(v.pool_id);
    pools.push({ name: v.pool?.name ?? null, water: v.pool?.water ?? "chlorine", settings: st.data as ReportPool["settings"], readings: v.readings ?? {}, done_at: v.done_at, doses: (v.doses ?? []).map((d) => ({ ...d, amount: Number(d.amount) || 0 })), tasks: v.tasks ?? [] });
  }
  return { pools, trees: tr.error ? null : (tr.data as ReportTrade["trees"]) };
}

export async function loadReportSource(jobId: string): Promise<ReportSource | { error: string }> {
  const sb = createClient();
  const { data, error } = await sb.rpc("tech_job", { p_job: jobId });
  if (error || !data) return { error: "The job couldn't be loaded." };
  const raw = data as Raw;
  const companyId = raw.job.company_id;
  const [cleanRes, co, prefs, logo, custLang, trade] = await Promise.all([
    sb.rpc("clean_review_get", { p_job: jobId, p_visit: null }),
    sb.from("companies").select("name").eq("id", companyId).maybeSingle(),
    sb.from("sales_prefs").select("org_info, pdf_settings").eq("company_id", companyId).maybeSingle(),
    logoBytes(companyId),
    customerLangOfJob(jobId),
    loadTrade(jobId, companyId),
  ]);
  const clean = (cleanRes.error || !cleanRes.data ? { enabled: false } : cleanRes.data) as Clean;
  const org = ((prefs.data?.org_info ?? {}) as { address?: string; phone?: string; email?: string; website?: string });
  const photos = (raw.photos ?? []).filter((p) => isImage(p.path) && p.file_type !== "pdf")
    // Paso 11.5: si la foto tiene marcas, al reporte va la versión marcada
    .map((p) => ({ path: p.marked_path || p.path, kind: p.kind, caption: p.caption, created_at: p.created_at, by: p.uploaded_by_name ?? null, marked: Boolean(p.marked_path) }));
  // Paso M.3h: las fotos que el técnico puso dentro del formulario también son del trabajo (la cámara de drenaje, solo si la dejó marcada para el reporte)
  const have = new Set(photos.map((p) => p.path));
  for (const f of raw.forms ?? []) {
    const fd = (f.data ?? {}) as FormData;
    if (f.kind === "drain_camera" && !fd.in_report) continue;
    for (const sec of visibleSections(f.kind, fd, f.def)) for (const y of sec.fields) {
      if (y.type !== "photos" && y.type !== "media") continue;
      for (const m of readMedia(fd[y.key]).photos) if (m.p && isImage(m.p) && !have.has(m.p)) {
        have.add(m.p);
        photos.push({ path: m.p, kind: m.t === "camera" ? "other" : m.t, caption: m.ft ? `${m.ft} ft` : null, created_at: f.submitted_at ?? "", by: f.submitted_by_name, marked: false });
      }
    }
  }
  const notes = (raw.events ?? []).filter((e) => e.kind === "note" && (e.message || e.detail)).map((e) => ({ id: e.id, text: (e.detail || e.message || "").trim(), by: e.actor_name, at: e.created_at }));
  const paths = [...photos.map((p) => p.path), ...(clean.issues ?? []).flatMap((i) => i.photos), ...(clean.review?.sign_path ? [clean.review.sign_path] : [])];
  const urls = paths.length ? await signJobFiles(jobId, paths) : {};
  const accent = (prefs.data?.pdf_settings as { accent?: string } | null)?.accent;
  return {
    brandColor: isHex(accent) ? accent : null,
    trade, raw, clean, companyName: (co.data?.name as string | undefined) ?? "", logo, custLang,
    companyLines: [org.phone, org.email, org.website, org.address].filter((x): x is string => Boolean(x && x.trim())),
    photos, notes, urls, jpgs: new Map(),
  };
}
async function jpgOf(src: ReportSource, path: string, max = 1000) {
  const key = `${path}@${max}`;
  if (src.jpgs.has(key)) return src.jpgs.get(key) ?? null;
  const url = src.urls[path];
  const b = url ? await toJpg(url, max) : null;
  src.jpgs.set(key, b); return b;
}

// Fotos que entran: lo elegido, o por omisión las primeras (Antes / Después primero)
export function defaultPhotoOrder(src: ReportSource) {
  const order = ["before", "after", "during", "serial"];
  // Las marcadas primero (muestran el problema), luego Antes / Después
  return [...src.photos].sort((a, b) => Number(b.marked) - Number(a.marked) || (order.indexOf(a.kind) + 9) % 9 - (order.indexOf(b.kind) + 9) % 9 || a.created_at.localeCompare(b.created_at));
}

export async function buildServiceReportDoc(src: ReportSource, opts: SROptions, lang: DocLang): Promise<SRDoc> {
  const R = reportTx(lang), x = X[lang];
  const ftx = await formTxFor(lang);
  const d = src.raw, j = d.job, show = opts.show;
  const visits = [...(d.visits ?? [])].sort((a, b) => a.visit_no - b.visit_no);
  const last = visits.filter((v) => v.finished_at).pop() ?? visits[visits.length - 1];
  const techs = Array.from(new Set(visits.flatMap((v) => (v.techs ?? []).map((t) => t.name)).filter(Boolean)));
  const when = last?.finished_at ?? j.finished_at ?? j.completed_at ?? last?.starts_at ?? null;
  const mins = last?.started_at && last?.finished_at ? Math.max(1, Math.round((+new Date(last.finished_at) - +new Date(last.started_at)) / 60000)) : 0;

  const facts = [
    { label: R.serviceDate, value: day(when, lang) || "-" },
    { label: x.attended, value: techs.join(", ") || "-" },
    { label: R.type, value: d.type?.name ?? R.service },
  ];
  if (mins) facts.push({ label: x.duration, value: `${x.min(mins)}` });

  const sections: SRSection[] = [];
  if (show.message && opts.message.trim()) sections.push({ kind: "message", title: x.message, text: opts.message.trim() });
  if (show.reason && j.description?.trim()) sections.push({ kind: "text", title: R.reason, text: j.description.trim() });

  if (show.trade) sections.push(...tradeSections(src.trade, lang));

  // Revisión al llegar
  const rv = src.clean.review;
  if (show.arrival && src.clean.enabled && rv?.arrival_status) {
    const issues = src.clean.issues ?? [];
    const items = await Promise.all(issues.map(async (i) => ({
      area: AREA[lang][i.area] ?? i.area, note: i.note, byLine: x.by(i.created_by_name ?? "", stamp(i.created_at, lang)),
      photos: (await Promise.all(i.photos.map((p) => jpgOf(src, p, 700)))).filter((b): b is Uint8Array => Boolean(b)),
    })));
    sections.push({ kind: "arrival", title: x.arrival, ok: !issues.length, status: issues.length ? x.arrivalIssues(issues.length) : x.arrivalOk,
      byLine: x.by(rv.arrival_by_name ?? "", stamp(rv.arrival_at, lang)), items });
  }

  // Checklist por cuarto
  if (show.checklist && d.checklist?.length) {
    const groups: { room: string; count: string; items: { label: string; done: boolean; who?: string }[]; done: number }[] = [];
    for (const c of d.checklist) {
      const m = /^([^:]{2,40}):\s*(.+)$/.exec(c.label);
      const room = m ? m[1].trim() : x.general, label = m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : c.label;
      let g = groups.find((y) => y.room === room);
      if (!g) { g = { room, count: "", items: [], done: 0 }; groups.push(g); }
      g.items.push({ label, done: c.done, who: show.checklistWho && c.done ? x.by(c.done_by_name ?? "", clock(c.done_at, lang)) : undefined });
      if (c.done) g.done++;
    }
    groups.forEach((g) => { g.count = `${g.done}/${g.items.length}`; });
    const done = d.checklist.filter((c) => c.done).length;
    sections.push({ kind: "checklist", title: src.clean.enabled ? x.checklist : x.checklistAny, summary: x.done(done, d.checklist.length), groups });
  }

  // Formularios del técnico
  if (show.forms) {
    for (const f of d.forms ?? []) {
      const fd = (f.data ?? {}) as FormData;
      // Paso M.1: la cámara de drenaje sale en el reporte solo si el técnico lo dejó marcado
      if (f.kind === "drain_camera" && !fd.in_report) continue;
      const rows: { cells: string[]; section?: boolean }[] = [];
      const office = new Set(visibleSections(f.kind, fd, f.def).flatMap((s) => s.fields).filter((y) => y.label === OFFICE_NOTE).map((y) => y.key)); // es para la oficina: el cliente nunca la ve
      for (const s of localizeSections(f.kind, visibleSections(f.kind, fd, f.def), ftx.tx)) {
        const filled = s.fields.filter((y) => y.key !== "in_report" && !office.has(y.key)).map((y) => [y.label, displayValue(y, fd[y.key], R.yes)] as const).filter(([, v]) => v);
        // Problemas de la línea: "38 ft · Raíces"
        if (s.fields.some((y) => y.type === "drain")) for (const x of readFindings(fd.findings)) filled.push([`${x.ft} ft`, `${DRAIN_PROBLEMS.find((o) => o.value === x.problem)?.label ?? x.problem}${x.note ? ` · ${x.note}` : ""}`]);
        if (!filled.length) continue;
        rows.push({ cells: [s.title], section: true });
        filled.forEach(([l, v]) => rows.push({ cells: [l, v] }));
      }
      if (rows.length) sections.push({ kind: "table", title: f.kind === "tune_up" ? R.tuneUp : f.def ? f.def.name : R.work(ftx.title(f.kind)), hideHeader: true, columns: [{ label: "", width: 1.3 }, { label: "", width: 2 }], rows });
    }
  }
  // Paso M.1b: firmas tomadas dentro de un formulario
  if (show.forms) for (const f of d.forms ?? []) {
    for (const s of visibleSections(f.kind, (f.data ?? {}) as FormData, f.def)) for (const y of s.fields) {
      const sg = y.type === "signature" ? readSignature((f.data ?? {})[y.key]) : null;
      if (sg) sections.push({ kind: "signature", title: x.signature, image: await jpgOf(src, sg.p, 600), name: sg.n ?? "", byLine: x.signedOn(stamp(f.submitted_at, lang)) });
    }
  }
  if (show.items) {
    const items = [...(d.lines ?? []).map((l) => ({ name: l.name, qty: Number(l.quantity) || 0, what: l.kind === "material" ? R.material : R.service })),
      ...(d.parts ?? []).filter((p) => !(d.lines ?? []).some((l) => l.name === p.name)).map((p) => ({ name: p.name, qty: Number(p.qty) || 0, what: R.part }))];
    if (items.length) sections.push({ kind: "table", title: R.items, columns: [{ label: R.desc, width: 4 }, { label: R.kind, width: 1.2 }, { label: R.qty, width: 0.7, align: "right" }], rows: items.map((i) => ({ cells: [i.name, i.what, String(i.qty)] })) });
  }
  if (show.equipment) {
    const eq = (d.equipment ?? []).filter((e) => e.is_active !== false);
    if (eq.length) sections.push({ kind: "table", title: R.equipment, columns: [{ label: R.equip, width: 2 }, { label: R.model, width: 1.6 }, { label: R.serial, width: 1.6 }], rows: eq.map((e) => ({ cells: [[e.brand, e.location_note].filter(Boolean).join(" · ") || R.equip, e.model ?? "-", e.serial ?? "-"] })) });
  }
  // Notas del colaborador (solo las elegidas)
  if (show.notes) {
    const chosen = src.notes.filter((n) => !opts.noteIds || opts.noteIds.includes(n.id));
    if (chosen.length) sections.push({ kind: "notes", title: x.notes, items: chosen.map((n) => ({ text: n.text, byLine: x.by(n.by ?? "", stamp(n.at, lang)) })) });
  }
  if (show.final && src.clean.enabled && rv?.final_at) sections.push({ kind: "final", title: x.final, byLine: x.finalBy(rv.final_by_name ?? "", stamp(rv.final_at, lang)), note: rv.final_note ?? undefined });
  if (show.signature && src.clean.enabled && rv?.sign_path) {
    sections.push({ kind: "signature", title: x.signature, image: await jpgOf(src, rv.sign_path, 600), name: rv.sign_name ?? "", byLine: x.signedOn(stamp(rv.sign_at, lang)) });
  }
  // Fotos elegidas
  if (show.photos) {
    const list = opts.photoPaths ? opts.photoPaths.map((p) => src.photos.find((y) => y.path === p)).filter((y): y is ReportSource["photos"][number] => Boolean(y))
      : defaultPhotoOrder(src).slice(0, 12);
    const items = (await Promise.all(list.slice(0, MAX_REPORT_PHOTOS).map(async (p) => {
      const b = await jpgOf(src, p.path);
      return b ? { jpg: b, caption: [R.photo[p.kind] ?? "", p.caption ?? ""].filter(Boolean).join(" · ") } : null;
    }))).filter((y): y is { jpg: Uint8Array; caption: string } => Boolean(y));
    if (items.length) sections.push({ kind: "photos", title: R.photos, items });
  }

  return {
    template: opts.template, brand: opts.brand, accent: opts.accent, lang, title: R.title,
    noBrand: noBrandNow(),
    company: { name: src.companyName, lines: src.companyLines, logo: src.logo },
    headline: { customer: j.customer_name, address: addressLine(j.site_address) || R.visit, number: R.jobNo(j.number) },
    facts, sections, thanks: R.thanks(src.companyName), footer: `${R.title} · ${R.jobNo(j.number)}`,
    fileName: pdfFileName(lang === "es" ? "reporte-de-servicio" : "service-report", j.number),
  };
}

// ---------- Para las pantallas que ya lo usaban ----------
export type ServiceReport = { title: string; fileName: string; build: () => Promise<Uint8Array>; photos: number; photosLeftOut: number; hasForm: boolean; options: SROptions; lang: DocLang; jobId: string; companyId: string };

// Paso 7.7: lo de fábrica de la empresa (Ajustes de Trabajos → Reporte para el cliente). Sin fotos ni notas elegidas.
export async function companySROptions(companyId: string): Promise<SROptions> {
  const { data } = await createClient().from("job_settings").select("report_defaults").eq("company_id", companyId).maybeSingle();
  const d = (data as { report_defaults?: Partial<SROptions> | null } | null)?.report_defaults;
  return d ? { ...normalizeSROptions(d), photoPaths: null, noteIds: null } : defaultSROptions();
}

// Opciones de la última vez (historial); si no hay, las de la empresa; si no, las de fábrica
export async function lastSROptions(jobId: string): Promise<SROptions> {
  const sb = createClient();
  const { data } = await sb.from("job_service_reports").select("options, template").eq("job_id", jobId).order("created_at", { ascending: false }).limit(1);
  const row = (data ?? [])[0] as { options?: Partial<SROptions>; template?: SRTemplate } | undefined;
  if (row) return normalizeSROptions({ ...row.options, template: row.template ?? row.options?.template });
  const { data: j } = await sb.from("jobs").select("company_id").eq("id", jobId).maybeSingle();
  return j?.company_id ? companySROptions(j.company_id as string) : defaultSROptions();
}

export async function makeServiceReport(src: ReportSource, opts: SROptions, lang: DocLang): Promise<ServiceReport> {
  const doc = await buildServiceReportDoc(src, opts, lang);
  const total = src.photos.length;
  const shown = doc.sections.find((s) => s.kind === "photos");
  const n = shown && shown.kind === "photos" ? shown.items.length : 0;
  let bytes: Uint8Array | null = null;
  return { title: doc.title, fileName: doc.fileName, photos: n, photosLeftOut: opts.show.photos ? Math.max(0, total - n) : total, hasForm: (src.raw.forms ?? []).length > 0,
    options: opts, lang, jobId: src.raw.job.id, companyId: src.raw.job.company_id, build: async () => (bytes ??= await buildServiceReportPdf(doc)) };
}

export async function loadServiceReport(jobId: string, _companyName: string, langIn?: DocLang, optsIn?: SROptions): Promise<ServiceReport | { error: string }> {
  const src = await loadReportSource(jobId);
  if ("error" in src) return src;
  const opts = optsIn ?? await lastSROptions(jobId);
  return makeServiceReport(src, opts, langIn ?? src.custLang);
}

export async function logServiceReport(r: { jobId: string; options: SROptions; lang: DocLang }, action: "saved" | "sent" | "downloaded" | "printed", extra: { invoiceId?: string; sentTo?: string } = {}) {
  await createClient().rpc("service_report_log", { p_job: r.jobId, p_action: action, p_template: r.options.template, p_lang: r.lang,
    p_options: r.options, p_invoice: extra.invoiceId ?? null, p_sent_to: extra.sentTo ?? null }).then(() => undefined, () => undefined);
}

export async function serviceReportAttachment(report: ServiceReport): Promise<{ filename: string; content: string }> {
  const bytes = await report.build();
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...Array.from(bytes.subarray(i, i + 0x8000)));
  return { filename: report.fileName, content: btoa(bin) };
}

// ---------- Paso 7.7 · Enlace público del reporte (/report/<token>) ----------
export const reportUrl = (token: string, origin = typeof window !== "undefined" ? window.location.origin : "") => `${origin}/report/${token}`;

// Sube el PDF a la carpeta privada y crea el renglón del historial con su enlace. Regresa el token.
export async function publishServiceReport(report: ServiceReport, o: { channel: "email" | "sms" | "whatsapp" | "link" | "native" | "invoice"; action?: "shared" | "sent"; invoiceId?: string; sentTo?: string }): Promise<string> {
  const sb = createClient();
  const bytes = await report.build();
  const path = `${report.companyId}/${report.jobId}/${crypto.randomUUID()}.pdf`;
  const up = await sb.storage.from("service-reports").upload(path, new Blob([bytes as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await sb.rpc("service_report_publish", { p_job: report.jobId, p_path: path, p_template: report.options.template, p_lang: report.lang,
    p_options: report.options, p_channel: o.channel, p_invoice: o.invoiceId ?? null, p_sent_to: o.sentTo ?? null, p_action: o.action ?? "shared" });
  if (error || !data) { await sb.storage.from("service-reports").remove([path]); throw new Error(error?.message ?? "publish"); }
  return data as string;
}

// Texto para mandarlo por mensaje o WhatsApp, en el idioma del reporte
export function reportTextMessage(lang: DocLang, v: { customer: string; company: string; number: string; url: string }) {
  const first = v.customer.split(/\s+/)[0] || v.customer;
  return lang === "es"
    ? `Hola ${first}, aquí está el reporte de su servicio (${v.number}) de ${v.company}: ${v.url}`
    : `Hi ${first}, here is your service report (${v.number}) from ${v.company}: ${v.url}`;
}

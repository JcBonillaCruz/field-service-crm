import type { AccessKey, SeoKind, Tr } from "@/lib/seo";
import type { Biz } from "@/lib/seo-data";

// =====================================================================
// Paso M.5b · Enlace del cliente: tipos, preguntas de ejemplo y archivos. Lo usan la pantalla del cliente y la de la agencia.
// Las reglas (quién ve qué, topes, avisos) viven en la base: sql/paso-m.5b-enlace-cliente.sql
// =====================================================================
export type Lang = "es" | "en";
export type SeoFile = { path: string; name: string; mime: string; url?: string };
export type MsgKind = "text" | "ask" | "approved" | "changes" | "photos" | "quiz" | "quiz_done" | "access";
export type QuizQ = { id: string; q: string; hint: string; a: string; files: SeoFile[]; at: string | null };
export type ApprovalStatus = "waiting" | "approved" | "changes" | "canceled";

// ---------- Lo que ve el cliente ----------
export type PortalView = {
  rev: number; today: string; first: string; business: string;
  // Paso M.5b2: su plan por etapas, en qué estamos ahora y lo que se ha hecho. El tiempo trabajado nunca llega aquí.
  plan: { start: string; days: number; day: number; names: string[] | null; on_time: boolean; steps: PortalStep[] };
  now: { title: string; tr: Tr; kind: SeoKind; who: string; note: string | null }[];
  did: { title: string; tr: Tr; qty: number; kind: SeoKind; at: string; url: string | null }[];
  biz: Biz | null; // Paso M.5c: «Cómo va tu negocio»
  reports: { month: string; at: string; url: string }[]; // Paso M.5e: los reportes en PDF que ya se le mandaron
  approvals: { id: string; title: string; note: string | null; url: string | null; files: SeoFile[]; status: ApprovalStatus; answer: string | null; at: string; answered_at: string | null }[];
  access: AccessKey[]; access_email: string | null; photos: { want: number; got: number; note: string | null } | null;
  quiz: QuizQ[] | null; quiz_done: boolean; unread: number;
  messages: { id: number; mine: boolean; author: string | null; kind: MsgKind; body: string | null; files: SeoFile[]; approval_id: string | null; at: string }[];
};
export type PortalStep = { stage: number; title: string; tr: Tr; qty: number; kind: SeoKind; due: string; st: "todo" | "doing" | "waiting" | "done"; url: string | null };
// El nombre de una tarea en el idioma que está leyendo el cliente
export const inLang = (x: { title: string; tr: Tr; qty?: number }, lang: Lang) => `${x.tr?.[lang] || x.title}${(x.qty ?? 1) > 1 ? ` · ${x.qty}` : ""}`;
export type PortalBrand = { company: string; logo: string | null; phone: string | null; powered: boolean };

// ---------- Lo que ve la agencia ----------
export type InboxRow = { id: string; name: string; kind: MsgKind; body: string | null; files: number; mine: boolean; at: string; title: string | null; unread: number };
export type SeoMsg = { id: number; from_client: boolean; author: string | null; kind: MsgKind; body: string | null; files: SeoFile[]; approval_id: string | null; created_at: string };
export type SeoApproval = { id: string; task_id: string | null; title: string; note: string | null; url: string | null; files: SeoFile[]; status: ApprovalStatus; answer: string | null; answered_at: string | null; created_at: string; done: boolean };
export type SeoThreadData = {
  today: string; more: boolean; messages: SeoMsg[]; approvals: SeoApproval[]; photos: SeoFile[]; tasks: { id: string; title: string; approve: boolean }[];
  client: { id: string; company_id: string; customer_id: string; status: string; name: string; person: string; language: string | null; email: string | null; phone: string | null; asked: AccessKey[] };
  link: { token: string; is_on: boolean; seen_at: string | null; client_read_id: number; photos_want: number | null; photos_got: number; photos_note: string | null; quiz: QuizQ[] | null; quiz_at: string | null; quiz_done_at: string | null; access_email: string | null; access_told: Partial<Record<AccessKey, string>> };
};
export const portalPath = (token: string) => `/client/${token}`;
export const answered = (q: QuizQ) => Boolean(q.a.trim() || q.files.length);

// Cuestionario de ejemplo: lo que hace falta para escribir la web y la ficha con la voz del dueño. Cada agencia lo cambia antes de mandarlo.
type Q = Pick<QuizQ, "id" | "q" | "hint">;
export const quizExample = (lang: Lang): Q[] => (lang === "es" ? [
  { id: "start", q: "¿Cómo empezó tu negocio?", hint: "Cuéntalo como se lo dirías a un cliente. Es lo que hace diferente a tu página." },
  { id: "services", q: "¿Qué servicios haces y cuáles quieres vender más?", hint: "Ponlos en orden, del que más te interesa al que menos." },
  { id: "areas", q: "¿En qué ciudades trabajas y hasta dónde vas?", hint: "Así sabemos en qué zonas conviene que te encuentren." },
  { id: "license", q: "¿Cuántos años llevas en esto y qué licencias o seguros tienes?", hint: "Google le da más confianza a quien demuestra su experiencia." },
  { id: "why", q: "¿Por qué te escogen a ti y no a otro?", hint: "Garantía, rapidez, trato, precio claro… lo que te dicen tus clientes." },
  { id: "job", q: "Cuéntanos un trabajo difícil que resolviste bien", hint: "Qué pasaba, qué hiciste y cómo quedó. Si tienes fotos, agrégalas." },
] : [
  { id: "start", q: "How did your business start?", hint: "Tell it the way you would tell a customer. It is what makes your page different." },
  { id: "services", q: "What services do you offer, and which ones do you want to sell more?", hint: "Put them in order, from the one you care about most." },
  { id: "areas", q: "Which cities do you work in, and how far do you go?", hint: "This tells us where people should be finding you." },
  { id: "license", q: "How many years have you been doing this, and what licenses or insurance do you have?", hint: "Google trusts businesses that can show their experience." },
  { id: "why", q: "Why do people choose you over someone else?", hint: "Warranty, speed, service, clear pricing… what your customers tell you." },
  { id: "job", q: "Tell us about a hard job you got right", hint: "What was wrong, what you did and how it turned out. Add photos if you have them." },
]);

// Cómo dar cada acceso, SIN contraseñas: lo usan "Pedir accesos" y el enlace del cliente
export const accessHow = (lang: Lang, email: string): Record<AccessKey, { name: string; how: string }> => (lang === "es" ? {
  gbp: { name: "Ficha de Google", how: `abre tu ficha, entra a "Configuración del perfil de negocio", luego "Personas y acceso", y agrega ${email} como administrador.` },
  gsc: { name: "Search Console", how: `entra a Configuración, "Usuarios y permisos", y agrega ${email} con permiso completo.` },
  ga4: { name: "Analytics", how: `entra a Administrar, "Gestión de accesos de la propiedad", y agrega ${email} como editor.` },
  wp: { name: "WordPress", how: `entra a Usuarios, "Añadir nuevo", y crea un usuario para ${email} con perfil de administrador.` },
  host: { name: "Dominio y hosting", how: `en tu cuenta busca "Compartir acceso" o "Delegar acceso" e invita a ${email}.` },
} : {
  gbp: { name: "Google Business Profile", how: `open your profile, go to "Business Profile settings", then "People and access", and add ${email} as a manager.` },
  gsc: { name: "Search Console", how: `go to Settings, "Users and permissions", and add ${email} with full permission.` },
  ga4: { name: "Analytics", how: `go to Admin, "Property access management", and add ${email} as an editor.` },
  wp: { name: "WordPress", how: `go to Users, "Add New", and create a user for ${email} with the administrator role.` },
  host: { name: "Domain and hosting", how: `in your account look for "Share access" or "Delegate access" and invite ${email}.` },
});

// ---------- Archivos ----------
export const MAX_FILE = 12 * 1024 * 1024;
export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf", "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };
export const isImg = (f: { mime: string }) => f.mime.startsWith("image/");
export const isAudio = (f: { mime: string }) => f.mime.startsWith("audio/");
export type Ready = { blob: Blob; name: string; mime: string };
// Las fotos se aligeran en el teléfono pero quedan con buen tamaño: van a la web y a la ficha (Google pide JPG o PNG, no WebP)
export async function prepare(file: File): Promise<Ready | "type" | "big"> {
  if (file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name)) {
    try {
      const { compressPhoto } = await import("@/lib/photo-compress");
      const c = await compressPhoto(file, { jpeg: true, target: 900 * 1024 });
      return { blob: c.blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", mime: c.mime };
    } catch { return "type"; }
  }
  if (file.type !== "application/pdf") return "type";
  return file.size > MAX_FILE ? "big" : { blob: file, name: file.name, mime: file.type };
}

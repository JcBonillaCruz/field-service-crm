// =====================================================================
// 26 dic 2026 · Crear y editar un trabajo o un plan es SIEMPRE una ventana flotante encima de donde estabas (NewJobHost).
// Ya no hay pantallas completas. Estas direcciones siguen sirviendo como enlaces: el clic abre la ventana, y si alguien
// las abre directo (otra pestaña, un favorito, un aviso) el servidor manda a la lista o la ficha con ?open= y se abre ahí.
//   /dashboard/jobs/new · /dashboard/jobs/<id>/edit · /dashboard/jobs/plans/new · /dashboard/jobs/plans/<id>/edit
// =====================================================================
const ID = "([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})";
export type FormTarget = { kind: "job" | "plan"; id: string | null; q: URLSearchParams };
export function formTarget(href: string, origin = "http://x"): FormTarget | null {
  let u: URL;
  try { u = new URL(href, origin); } catch { return null; }
  if (u.origin !== new URL(origin).origin) return null;
  const p = u.pathname.replace(/\/$/, "");
  if (p === "/dashboard/jobs/new") return { kind: "job", id: null, q: u.searchParams };
  if (p === "/dashboard/jobs/plans/new") return { kind: "plan", id: null, q: u.searchParams };
  const plan = p.match(new RegExp(`^/dashboard/jobs/plans/${ID}/edit$`, "i")), job = p.match(new RegExp(`^/dashboard/jobs/${ID}/edit$`, "i"));
  return plan ? { kind: "plan", id: plan[1], q: u.searchParams } : job ? { kind: "job", id: job[1], q: u.searchParams } : null;
}
export const FORM_EVENT = "bp:form";
// Para botones (los enlaces normales no la necesitan)
export function openForm(href: string) {
  const taken = !window.dispatchEvent(new CustomEvent(FORM_EVENT, { detail: href, cancelable: true }));
  if (!taken) window.location.assign(href);
}
// Solo servidor: a dónde mandar una dirección vieja
export const formRedirect = (base: string, path: string, sp?: Record<string, string | string[] | undefined>) => {
  const q = new URLSearchParams(Object.entries(sp ?? {}).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
  return `${base}?open=${encodeURIComponent(path + (q ? `?${q}` : ""))}`;
};

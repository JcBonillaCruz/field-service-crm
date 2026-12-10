import type { SupabaseClient } from "@supabase/supabase-js";

// Vistas, orden y búsqueda de la lista de clientes (los usan la lista y la exportación)
export const VIEWS = [
  { value: "all", label: "All Customers" },
  { value: "residential", label: "Residential" },
  { value: "commercial", label: "Commercial" },
] as const;

// Filtros extra que aparecen SOLO en móvil (el escritorio mantiene VIEWS)
export const MOBILE_FILTERS = [
  { value: "all", label: "All customers" },
  { value: "residential", label: "Residential" },
  { value: "commercial", label: "Commercial" },
  { value: "missing-phone", label: "Missing phone" },
  { value: "missing-email", label: "Missing email" },
  { value: "missing-address", label: "Missing address" },
] as const;

export function filterLabel(v: string) {
  return MOBILE_FILTERS.find((f) => f.value === v)?.label ?? "All customers";
}

export const SORTS = [
  { value: "name", label: "Name", column: "display_name" },
  { value: "company", label: "Company name", column: "company_name" },
  { value: "email", label: "Email", column: "email" },
  { value: "created", label: "Created time", column: "created_at" },
] as const;

// C.4e: clientes nuevos por fecha (tarjetas de resumen arriba de la lista)
export const SINCE = ["30d", "month", "2m", "3m", "year"] as const;
export type Since = (typeof SINCE)[number];
export function sinceStart(v: string, now = new Date()): Date | null {
  const d = new Date(now);
  if (v === "30d") { d.setDate(d.getDate() - 30); return d; }
  if (v === "2m") { d.setDate(d.getDate() - 60); return d; }
  if (v === "3m") { d.setDate(d.getDate() - 90); return d; }
  if (v === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  if (v === "year") return new Date(now.getFullYear(), 0, 1);
  return null;
}

export type ListParams = { q: string; view: string; sort: string; dir: "asc" | "desc"; since?: string };

export function readListParams(sp: Record<string, string | undefined>): ListParams {
  const view = MOBILE_FILTERS.some((v) => v.value === sp.view) ? sp.view! : "all";
  const sort = SORTS.some((s) => s.value === sp.sort) ? sp.sort! : "name";
  const dir = sp.dir === "desc" ? "desc" : "asc";
  const since = (SINCE as readonly string[]).includes(sp.since ?? "") ? sp.since : undefined;
  return { q: (sp.q ?? "").trim(), view, sort, dir, since };
}

export function listQueryString(p: Partial<ListParams>) {
  const s = new URLSearchParams();
  if (p.q) s.set("q", p.q);
  if (p.view && p.view !== "all") s.set("view", p.view);
  if (p.sort && p.sort !== "name") s.set("sort", p.sort);
  if (p.dir === "desc") s.set("dir", "desc");
  if (p.since) s.set("since", p.since);
  const str = s.toString();
  return str ? `?${str}` : "";
}

export function customerListQuery(supabase: SupabaseClient, companyId: string, p: ListParams, select: string) {
  let query = supabase
    .from("customers")
    .select(select)
    .eq("company_id", companyId)
    .eq("is_archived", false);

  if (p.view === "residential" || p.view === "commercial") query = query.eq("customer_type", p.view);
  const from = p.since ? sinceStart(p.since) : null;
  if (from) query = query.gte("created_at", from.toISOString());

  if (p.q) {
    const safe = p.q.replace(/[,()%*\\]/g, " ").trim();
    const digits = p.q.replace(/\D/g, "");
    const parts = [`display_name.ilike.%${safe}%`, `nickname.ilike.%${safe}%`, `contact_search.ilike.%${safe.toLowerCase()}%`];
    if (digits.length >= 3) parts.push(`contact_search.like.%${digits}%`);
    query = query.or(parts.join(","));
  }

  const column = SORTS.find((s) => s.value === p.sort)!.column;
  query = query.order(column, { ascending: p.dir === "asc", nullsFirst: false });
  if (column !== "display_name") query = query.order("display_name");
  return query;
}

// ----- Filtro y orden del lado del cliente (para la lista con pantallas divididas) -----
export type ListRow = {
  id: string;
  display_name: string;
  nickname?: string | null; // Paso 8.1
  customer_type: "residential" | "commercial";
  company_name: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  contact_search: string | null;
  created_at: string;
  customer_addresses: { city: string; state: string | null; country: string; is_primary: boolean }[];
};

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterSortCustomers(list: ListRow[], p: ListParams): ListRow[] {
  let out = list;
  if (p.view === "residential" || p.view === "commercial") out = out.filter((c) => c.customer_type === p.view);
  else if (p.view === "missing-phone") out = out.filter((c) => !c.phone);
  else if (p.view === "missing-email") out = out.filter((c) => !c.email);
  else if (p.view === "missing-address") out = out.filter((c) => c.customer_addresses.length === 0);
  const from = p.since ? sinceStart(p.since) : null;
  if (from) out = out.filter((c) => new Date(c.created_at) >= from);

  if (p.q.trim()) {
    const terms = fold(p.q).split(/\s+/).filter(Boolean);
    const digits = p.q.replace(/\D/g, "");
    out = out.filter((c) => {
      const blob = `${fold(c.display_name)} ${fold(c.nickname ?? "")} ${fold(c.first_name ?? "")} ${fold(c.last_name ?? "")} ${fold(c.company_name ?? "")} ${c.contact_search ?? ""}`;
      if (terms.every((t) => blob.includes(t))) return true;              // todas las palabras
      if (digits.length >= 3 && (c.contact_search ?? "").includes(digits)) return true;  // o por teléfono
      return false;
    });
  }

  const column = SORTS.find((s) => s.value === p.sort)!.column as keyof ListRow;
  const factor = p.dir === "asc" ? 1 : -1;
  return [...out].sort((a, b) => {
    const av = (a[column] ?? "") as string;
    const bv = (b[column] ?? "") as string;
    const cmp = column === "created_at" ? av.localeCompare(bv) : fold(av).localeCompare(fold(bv));
    return (cmp || fold(a.display_name).localeCompare(fold(b.display_name))) * factor;
  });
}

import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Item, canManageCatalog } from "@/lib/catalog";
import { InvCategory, InvLocation } from "@/lib/inventory";
import NoAccess from "@/components/customers/NoAccess";
import NewItem from "@/components/catalog/NewItem";

export const dynamic = "force-dynamic";

export default async function NewItemPage({ searchParams }: { searchParams: { clone?: string; sku?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageCatalog(current.role)) return <NoAccess />;
  const loadLocs = () => supabase.from("inventory_locations").select("id, name, kind, is_default, assigned_user_id").eq("company_id", current.id).eq("is_active", true).order("is_default", { ascending: false }).order("name");
  const [first, cats, src] = await Promise.all([
    loadLocs(),
    supabase.from("item_categories").select("id, name").eq("company_id", current.id).order("name"),
    searchParams.clone ? supabase.from("items").select("*").eq("id", searchParams.clone).eq("company_id", current.id).maybeSingle() : null,
  ]);
  let locs = first;
  // Compañía que todavía no abre Inventario: se crea su almacén principal
  if (!locs.error && !locs.data?.length) {
    await supabase.rpc("inv_default_location", { p_company: current.id });
    locs = await loadLocs();
  }
  return <NewItem companyId={current.id} clone={(src?.data as Item | null) ?? undefined} scannedSku={searchParams.sku?.slice(0, 120)}
    locations={(locs.data ?? []) as InvLocation[]} categories={(cats.data ?? []) as InvCategory[]} />;
}

"use client";

import { useEffect, useState } from "react";
import { Item, ItemType } from "@/lib/catalog";
import { InvCategory, InvLocation } from "@/lib/inventory";
import { defaultAccounts, readItemPrefs } from "@/lib/item-prefs";
import ItemForm from "@/components/catalog/ItemForm";
import InventoryItemForm from "@/components/inventory/InventoryItemForm";
import { ItemDraft } from "@/components/catalog/KindPicker";

type CloneItem = Item & { purchase_unit?: string | null; units_per_purchase?: number | null };

// Paso P.1 · Ventas → Nuevo: Producto abre el formulario de Inventario; Servicio, el corto. Todo queda en la misma lista (items).
export default function NewItem({ companyId, clone, scannedSku, locations, categories }: {
  companyId: string; clone?: CloneItem; scannedSku?: string; locations: InvLocation[]; categories: InvCategory[];
}) {
  const [kind, setKind] = useState<ItemType>(clone?.item_type ?? "goods");
  const [rev, setRev] = useState(0); // al cambiar, el formulario se arma de nuevo con el borrador
  const [draft, setDraft] = useState<ItemDraft>(() => ({
    name: clone?.name ?? "", unit: clone ? clone.unit ?? "" : "each", price: clone ? String(clone.selling_price) : "",
    description: clone?.description ?? "", taxable: clone?.taxable !== false,
    accounts: { goods: "Sales", service: "Service Income", ...(clone ? { [clone.item_type]: clone.account } : {}) },
    goods: clone?.item_type === "goods" ? {
      sku: "", category: clone.category_id ?? null, location: "", qty: "", min: "", cost: clone.cost_price ? String(clone.cost_price) : "",
      buyUnit: clone.purchase_unit ?? "", perBuy: Number(clone.units_per_purchase) > 1 ? String(clone.units_per_purchase) : "", photos: [],
    } : undefined,
  }));

  // Preferencias de esta compañía (viven en el navegador). Un código escaneado siempre es un producto.
  useEffect(() => {
    if (clone) return;
    const p = readItemPrefs(companyId);
    if (!scannedSku) setKind(p.defaultType);
    setDraft((d) => ({ ...d, unit: p.defaultUnit, accounts: defaultAccounts(p) }));
    setRev((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Al duplicar se copia la foto, solo si sigue siendo del mismo tipo (y una sola vez: si la quitaron, no regresa)
  const [switched, setSwitched] = useState(false);
  const cloneImage = clone && clone.item_type === kind && !(switched && kind === "goods") ? clone.image_url ?? undefined : undefined;
  const sales = { draft, onKind: (k: ItemType, d: ItemDraft) => { setDraft(d); setKind(k); setSwitched(true); }, cloneImage };
  return kind === "goods"
    ? <InventoryItemForm key={rev} companyId={companyId} locations={locations} categories={categories} scannedSku={scannedSku} sales={sales} />
    : <ItemForm key={rev} companyId={companyId} fresh={sales} />;
}

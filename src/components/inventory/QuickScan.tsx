"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BarcodeScanner from "@/components/catalog/BarcodeScanner";
import StockModal, { StockModalItem } from "@/components/inventory/StockModal";
import { Toast } from "@/components/sales/SalesBits";
import { InvLocation, InvStock, invError } from "@/lib/inventory";
import { useInvTx } from "@/i18n/useInvTx";

type Found = {
  found: true;
  item: StockModalItem & { selling_price?: number };
  stock: { location_id: string; name: string; kind: string; qty: number; min_qty: number }[];
};
type Missing = { found: false; catalog_item: { id: string; name: string; item_type: string } | null };

// =====================================================================
// Paso 6.21 · Botón "Scan" que abre la CÁMARA directo (sin pasar por la pantalla de Scan).
//   · Código conocido  → ventana emergente para agregar / quitar / contar ese producto
//   · Código nuevo     → New Item con ese código ya puesto como SKU
//   · Está en Finances → pantalla de Scan con ese código (para empezar a controlarlo en inventario)
// =====================================================================
export default function QuickScan({ companyId, locations, className, label, children }: {
  companyId: string; locations: InvLocation[]; className: string; label: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const ix = useInvTx();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [toast, setToast] = useState("");

  const say = (text: string) => { setToast(text); setTimeout(() => setToast(""), 2600); };

  async function lookup(code: string) {
    setOpen(false);
    const { data, error } = await createClient().rpc("inv_lookup", { p_company: companyId, p_code: code });
    if (error) return say(ix.err(invError(error)));
    const r = data as Found | Missing;
    if (r.found) return setFound(r);
    if (r.catalog_item) return router.push(`/dashboard/inventory/scan?code=${encodeURIComponent(code)}`);
    router.push(`/dashboard/inventory/new?sku=${encodeURIComponent(code)}`);
  }

  // Ubicaciones: las de la empresa; si alguna no vino, se arma con lo que devolvió la búsqueda
  const locs: InvLocation[] = locations.length ? locations : (found?.stock ?? []).map((s, i) => ({
    id: s.location_id, name: s.name, kind: s.kind === "van" ? "van" : "warehouse", is_default: i === 0, assigned_user_id: null,
  }));
  const rows: InvStock[] = (found?.stock ?? []).map((s) => ({ item_id: found!.item.id, location_id: s.location_id, qty: Number(s.qty), min_qty: Number(s.min_qty ?? 0) }));

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={label} title={label} className={className}>{children}</button>
      <BarcodeScanner open={open} everywhere onClose={() => setOpen(false)} onCode={lookup} />
      {found && (
        <StockModal open companyId={companyId} item={found.item} locations={locs} rows={rows}
          onClose={() => setFound(null)}
          onScanAgain={() => { setFound(null); setOpen(true); }}
          onDone={(msg, ok) => { say(msg); if (ok) router.refresh(); }} />
      )}
      <Toast text={toast} />
    </>
  );
}

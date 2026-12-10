import ShopOrderPage from "../[id]/page";

export const dynamic = "force-dynamic";

// Paso C.9 · Nueva orden de gabinetes (la misma pantalla de la orden, vacía)
export default async function NewShopOrderPage({ searchParams }: { searchParams: { customer?: string } }) {
  return ShopOrderPage({ params: { id: "new" }, searchParams });
}

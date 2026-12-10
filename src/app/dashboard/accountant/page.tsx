import AccountantScreen, { type AccParams } from "@/components/finances/AccountantScreen";

export const dynamic = "force-dynamic";

// Paso 10.5 · Finanzas → Contador
export default function AccountantPage({ searchParams }: { searchParams?: AccParams }) {
  return <AccountantScreen searchParams={searchParams} base="/dashboard/accountant" />;
}

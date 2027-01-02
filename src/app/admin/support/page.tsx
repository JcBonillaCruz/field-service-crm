import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { PageTitle } from "@/components/admin/ui";
import SupportDesk from "@/components/admin/SupportDesk";
import type { AdminSupportItem } from "@/lib/support";

export const dynamic = "force-dynamic";

// Paso N.3 · Tickets y sugerencias que mandan desde la app (y desde la pantalla de entrar)
export default async function AdminSupportPage({ searchParams }: { searchParams: { id?: string } }) {
  const { db } = await requireAdminPage();
  const t = await getTranslations("adminSupport");
  const { data } = await db.from("support_requests")
    .select("id, number, kind, topic, message, status, created_at, updated_at, email, name, phone, page, lang, company_id, companies ( name ), support_messages ( id, from_admin, author_name, body, created_at )")
    .order("updated_at", { ascending: false }).limit(300);
  const items = ((data ?? []) as unknown as (Omit<AdminSupportItem, "messages" | "company"> & { companies: { name: string } | null; support_messages: AdminSupportItem["messages"] | null })[])
    .map(({ companies, support_messages, ...r }) => ({ ...r, company: companies?.name ?? null, messages: (support_messages ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at)) }));
  return (
    <>
      <PageTitle title={t("title")} sub={t("sub")} />
      <SupportDesk items={items} openId={searchParams.id ?? null} />
    </>
  );
}

import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage, showsTestCompanies } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany } from "@/lib/admin-data";
import AdminCompanies from "@/components/admin/AdminCompanies";
import RegisterPayment from "@/components/admin/RegisterPayment";
import { PageTitle } from "@/components/admin/ui";

export default async function AdminCompaniesPage({ searchParams }: { searchParams: { q?: string; open?: string } }) {
  const { db, env } = await requireAdminPage();
  if (searchParams.open && /^[0-9a-f-]{36}$/i.test(searchParams.open)) redirect(`/admin/companies/${searchParams.open}`); // enlaces de antes
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data }, settings] = await Promise.all([db.rpc("admin_companies"), platformSettings(db)]);
  const rows = ((data ?? []) as AdminCompany[]).filter((c) => showsTestCompanies(env) || !c.is_demo);
  return (
    <>
      <PageTitle title={t("nav.companies")} sub={t("companiesSub", { n: rows.length })}
        action={<RegisterPayment companies={rows.map((c) => ({ id: c.id, name: c.name }))} prices={settings.prices} primary />} />
      <AdminCompanies rows={rows} locale={locale} initialQ={searchParams.q ?? ""} />
    </>
  );
}

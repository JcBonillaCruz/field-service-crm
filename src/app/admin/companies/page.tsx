import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany } from "@/lib/admin-data";
import AdminCompanies from "@/components/admin/AdminCompanies";
import { PageTitle } from "@/components/admin/ui";

export default async function AdminCompaniesPage() {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data }, settings] = await Promise.all([db.rpc("admin_companies"), platformSettings()]);
  const rows = ((data ?? []) as AdminCompany[]).filter((c) => !c.is_demo);
  return (
    <>
      <PageTitle title={t("nav.companies")} sub={t("companiesSub", { n: rows.length })} />
      <AdminCompanies rows={rows} locale={locale} prices={settings.prices} />
    </>
  );
}

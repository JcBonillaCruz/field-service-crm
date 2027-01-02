import { getTranslations } from "next-intl/server";
import { isBetaDeploy, requireAdminPage } from "@/lib/admin-guard";
import { AdminCompany } from "@/lib/admin-data";
import { PageTitle } from "@/components/admin/ui";
import LabPanel from "@/components/admin/LabPanel";

export default async function AdminLab() {
  const { db, env } = await requireAdminPage();
  const openBase = env === "beta" && !isBetaDeploy() ? (process.env.BETA_APP_URL || "https://beta.brightproapp.com") : "";
  const t = await getTranslations("admin");
  const { data } = await db.rpc("admin_companies");
  const demos = ((data ?? []) as AdminCompany[]).filter((c) => c.is_demo).map((c) => ({ id: c.id, name: c.name, industry: c.industry, customers: c.customers, jobs: c.jobs, invoices: c.invoices }));
  return (
    <>
      <PageTitle title={t("nav.lab")} sub={t("labSub")} />
      <LabPanel demos={demos} openBase={openBase} />
    </>
  );
}

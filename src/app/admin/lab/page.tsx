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
      <section className="mt-6 rounded-[14px] border border-[#e6e9ed] bg-white p-5">
        <h2 className="mb-3 text-[15px] font-bold">{t("x.versions")}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#e6e9ed] p-4"><b className="text-[14px]">Production · 1.1</b><p className="mt-1 text-[12.5px] leading-relaxed text-[#5b6675]">{t("x.prodInfo")}</p></div>
          <div className="rounded-xl border border-[#e6e9ed] p-4"><b className="text-[14px]">Beta · 1.2</b><p className="mt-1 text-[12.5px] leading-relaxed text-[#5b6675]">{t("x.betaInfo")}</p></div>
        </div>
        {isBetaDeploy() && <p className="mt-3 text-[12.5px] font-semibold text-[#b4501f]">{t("x.youAreOnBeta")}</p>}
      </section>
    </>
  );
}

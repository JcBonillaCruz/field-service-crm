import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import AdminSettingsForm from "@/components/admin/AdminSettingsForm";
import { PageTitle } from "@/components/admin/ui";

export default async function AdminSettings() {
  await requireAdminPage();
  const t = await getTranslations("admin");
  const s = await platformSettings();
  return (
    <>
      <PageTitle title={t("settingsTitle")} sub={t("settingsSub")} />
      <AdminSettingsForm initial={s} />
    </>
  );
}

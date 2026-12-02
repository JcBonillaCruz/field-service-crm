import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import AdminSettingsForm from "@/components/admin/AdminSettingsForm";

export default async function AdminSettings() {
  await requireAdminPage();
  const t = await getTranslations("admin");
  const s = await platformSettings();
  return (
    <>
      <h1 className="text-[1.6rem] font-semibold tracking-tight text-[#0b1f3a]">{t("settingsTitle")}</h1>
      <AdminSettingsForm initial={s} />
    </>
  );
}

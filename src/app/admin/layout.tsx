import { getTranslations } from "next-intl/server";
import { betaReady, isBetaDeploy, requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { admin } from "@/lib/push";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminTopBar from "@/components/admin/AdminTopBar";
import type { Metadata, Viewport } from "next";

export const dynamic = "force-dynamic";

// Paso 10.8c: el panel se instala como su propia app ("BrightPro Admin", ícono negro), aparte de la app normal
const BETA = /beta/i.test(process.env.NEXT_PUBLIC_APP_VERSION || "");
export const metadata: Metadata = {
  title: BETA ? "Admin Beta | BrightPro" : "Admin | BrightPro",
  manifest: "/pwa/admin.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: BETA ? "Admin Beta" : "BP Admin" },
  icons: { apple: BETA ? "/icon-admin-beta-apple.png" : "/icon-admin-apple.png" },
};
export const viewport: Viewport = { themeColor: BETA ? "#34393f" : "#0a0a0c" };

// Paso 6.27 · Panel del superusuario: menú gris a la izquierda y pantallas a todo lo ancho
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { email, db, env } = await requireAdminPage();
  const t = await getTranslations("admin");
  const [settings, { data: cos }, { data: adm }] = await Promise.all([
    platformSettings(db),
    db.from("companies").select("id").eq("is_demo", false),
    admin()!.from("platform_admins").select("email"),
  ]);
  const version = process.env.NEXT_PUBLIC_APP_VERSION || "1.2";
  const envInfo = { env, betaReady: betaReady(), betaDeploy: isBetaDeploy(), version };
  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#0b1f3a]">
      <AdminSidebar email={email} companies={(cos ?? []).length} envInfo={envInfo} settings={settings}
        admins={((adm ?? []) as { email: string }[]).map((a) => a.email)} />
      <div className="lg:pl-[264px]">
        <AdminTopBar env={env} betaDeploy={envInfo.betaDeploy} searchLabel={t("x.searchAll")} />
        <main className="px-4 py-6 sm:px-7">{children}</main>
      </div>
    </div>
  );
}

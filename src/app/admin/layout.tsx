import Link from "next/link";
import { getTranslations } from "next-intl/server";
import SignOutButton from "@/components/SignOutButton";
import { requireAdminPage } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 6.25 · Panel del superusuario de BrightPro
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { email } = await requireAdminPage();
  const t = await getTranslations("admin");
  const link = "whitespace-nowrap rounded-lg px-3 py-1.5 text-[14.5px] font-medium text-white/80 hover:bg-white/10 hover:text-white";
  return (
    <div className="min-h-screen bg-[#f4f6f8]">
      <header className="sticky top-0 z-30 bg-[#0b1f3a] text-white">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-2 px-4 sm:px-6">
          <Link href="/admin" className="mr-3 flex items-center gap-2 font-semibold">
            <span className="rounded-md bg-[#e8713a] px-1.5 py-0.5 text-[12px] font-bold">BP</span>
            <span className="whitespace-nowrap">{t("title")}</span>
          </Link>
          <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            <Link href="/admin" className={link}>{t("navCompanies")}</Link>
            <Link href="/admin/settings" className={link}>{t("navSettings")}</Link>
            <Link href="/dashboard" className={link}>{t("navApp")}</Link>
          </nav>
          <span className="hidden text-[13px] text-white/60 md:inline">{email}</span>
          <div className="[&_button]:text-white/80"><SignOutButton /></div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

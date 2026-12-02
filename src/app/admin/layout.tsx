import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import AdminNav from "@/components/admin/AdminNav";
import AdminIcon from "@/components/admin/AdminIcon";
import AdminSignOut from "@/components/admin/AdminSignOut";
import LanguagePicker from "@/components/LanguagePicker";

export const dynamic = "force-dynamic";

// Paso 6.26 · Panel del superusuario, en tonos claros: menú a la izquierda, sesión siempre a la vista
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { email } = await requireAdminPage();
  const t = await getTranslations("admin");
  return (
    <div className="min-h-screen bg-[#f6f8fa] text-[#0b1f3a]">
      {/* Escritorio: menú fijo a la izquierda */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <Link href="/admin" className="flex items-center gap-2.5 px-6 pb-6 pt-7">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-brightpro.png" alt="BrightPro" width={132} height={34} className="h-8 w-auto" />
          <span className="rounded-md bg-[#fff1e8] px-2 py-0.5 text-[11.5px] font-semibold uppercase tracking-wide text-[#c2571f]">Admin</span>
        </Link>
        <div className="px-3"><AdminNav /></div>
        <div className="mt-auto space-y-2 border-t border-slate-100 p-4">
          <Link href="/dashboard" prefetch={false} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14.5px] font-medium text-slate-600 hover:bg-slate-100 hover:text-[#0b1f3a]">
            <AdminIcon name="open" size={19} className="text-slate-400" />{t("openApp")}
          </Link>
          <AdminSignOut label={t("signOut")} />
          <p className="truncate px-3 pt-1 text-[12.5px] text-slate-400" title={email}>{email}</p>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-brightpro.png" alt="BrightPro" width={110} height={28} className="h-7 w-auto lg:hidden" />
            <div className="ml-auto flex items-center gap-2">
              <LanguagePicker compact />
              <span className="lg:hidden"><AdminSignOut label={t("signOut")} compact /></span>
            </div>
          </div>
          <div className="lg:hidden"><AdminNav row /></div>
        </header>
        <main className="mx-auto max-w-[1320px] px-4 py-7 sm:px-8">{children}</main>
      </div>
    </div>
  );
}

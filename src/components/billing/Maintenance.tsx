import { getTranslations } from "next-intl/server";
import SignOutButton from "@/components/SignOutButton";

// Paso 6.25: modo mantenimiento (lo enciende el superusuario). Nadie entra hasta que se apague.
export default async function Maintenance({ message }: { message: string | null }) {
  const t = await getTranslations("planLock");
  return (
    <main data-bp-ready className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-[0_12px_40px_rgba(15,40,60,0.08)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-brightpro.png" alt="BrightPro" width={150} height={40} className="mx-auto h-8 w-auto" />
        <h1 className="mt-6 text-[1.5rem] font-semibold text-[#0b1f3a]">{t("maintTitle")}</h1>
        <p className="mt-2 text-[15px] text-slate-600">{message || t("maintSub")}</p>
        <div className="mt-6"><SignOutButton /></div>
      </div>
    </main>
  );
}

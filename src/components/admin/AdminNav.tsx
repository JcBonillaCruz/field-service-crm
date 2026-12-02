"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";

const ITEMS = [
  { href: "/admin", key: "overview", icon: "dashboard" },
  { href: "/admin/companies", key: "companies", icon: "building" },
  { href: "/admin/payments", key: "payments", icon: "cash" },
  { href: "/admin/messages", key: "messages", icon: "send" },
  { href: "/admin/lab", key: "lab", icon: "flask" },
  { href: "/admin/settings", key: "settings", icon: "settings" },
] as const;

// Paso 6.26: menú del panel. En escritorio es columna; en celular, una fila que se desliza.
export default function AdminNav({ row = false }: { row?: boolean }) {
  const t = useTranslations("admin.nav");
  const path = usePathname() || "";
  const on = (h: string) => (h === "/admin" ? path === "/admin" : path.startsWith(h));
  return (
    <nav className={row ? "flex gap-1 overflow-x-auto px-3 pb-2" : "flex flex-col gap-0.5"}>
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} prefetch={false}
          className={`group flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-[14.5px] font-medium transition-colors ${on(i.href) ? "bg-[#fff1e8] text-[#c2571f]" : "text-slate-600 hover:bg-slate-100 hover:text-[#0b1f3a]"}`}>
          <AdminIcon name={i.icon} size={19} className={`transition-transform duration-200 group-hover:scale-110 ${on(i.href) ? "text-[#e8713a]" : "text-slate-400 group-hover:text-[#0b1f3a]"}`} />
          {t(i.key)}
        </Link>
      ))}
    </nav>
  );
}

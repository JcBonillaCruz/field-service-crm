"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

// Si una página ya no existe (ej. borraste una factura y tocaste "atrás" en el celular),
// en vez del error 404 te llevamos al inicio.
export default function NotFound() {
  const t = useTranslations("auth");
  const path = usePathname() || "";
  const isPublic = path.startsWith("/share");
  useEffect(() => {
    if (isPublic) return; // los clientes que abren un enlace viejo solo ven el aviso
    const to = path.startsWith("/print") ? "/" : "/dashboard";
    // Cambio de página completo a propósito: con router.replace, Next 14 a veces se caía aquí (React #310) y la pantalla quedaba
    // en "Application error" (ej. crear o cambiar de compañía estando en una orden del Taller que la nueva no tiene).
    const t = setTimeout(() => window.location.replace(to), 150);
    return () => clearTimeout(t);
  }, [path, isPublic]);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
      {!isPublic && <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#d7f1eb] border-t-[#0f766e]" />}
      <p className="text-[15px] font-medium text-[#0b1f3a]">{isPublic ? t("nfLink") : t("nfPage")}</p>
      <p className="text-[13px] text-slate-500">{isPublic ? t("nfLinkSub") : t("nfHome")}</p>
    </div>
  );
}

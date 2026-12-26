"use client";

import dynamic from "next/dynamic";

// =====================================================================
// 26 dic 2026 · Los textos de la app viajan UNA vez, en un archivo que el navegador guarda.
// Antes iban dentro de cada página y de cada actualización en vivo (unos 190 KB comprimidos cada vez):
// eso gastaba procesador en Vercel y hacía más lenta cada pantalla. Cada idioma es su propio archivo.
// =====================================================================
export type TextsProps = { mod?: string; children: React.ReactNode };
const Es = dynamic(() => import("@/i18n/TextsEs"));
const En = dynamic(() => import("@/i18n/TextsEn"));
export default function ClientTexts({ locale, ...p }: TextsProps & { locale: string }) {
  return locale === "es" ? <Es {...p} /> : <En {...p} />;
}

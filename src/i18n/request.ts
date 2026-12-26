import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { MODULE_COOKIE, forModule } from "@/i18n/module-words";
import { requestLocale } from "@/i18n/locale";

// Textos para los componentes del SERVIDOR (getTranslations). Los del navegador llegan por ClientTexts.
// 26 dic 2026: solo se carga el idioma que se usa. El idioma guardado en el perfil se copia a la cookie con <LanguageSync />.
// Al español no le puede faltar nada: scripts/check-texts.mjs detiene la subida si falta un texto.
export default getRequestConfig(async () => {
  const locale = requestLocale();
  const texts = (locale === "es" ? await import("@/messages/es.json") : await import("@/messages/en.json")).default;
  return {
    locale,
    // Paso 7.2: en empresas de limpieza "técnico/van" se dicen "colaborador/carro"
    messages: forModule(texts as Parameters<typeof forModule>[0], locale, cookies().get(MODULE_COOKIE)?.value),
    timeZone: "America/Chicago",
  };
});

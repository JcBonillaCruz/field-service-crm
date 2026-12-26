import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, type Locale, fromAcceptLanguage, isLocale } from "@/i18n/config";

// Idioma de la petición: 1) la cookie bp_lang, 2) el idioma del navegador, 3) inglés. No consulta la base ni carga los textos.
export function requestLocale(): Locale {
  const saved = cookies().get(LOCALE_COOKIE)?.value;
  return isLocale(saved) ? saved : fromAcceptLanguage(headers().get("accept-language"));
}

import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import SplashScreen from "@/components/SplashScreen";
import ConfirmHost from "@/components/ConfirmHost";
import InstallPrompt from "@/components/InstallPrompt";
import DropdownRoom from "@/components/DropdownRoom";
import NavProgress from "@/components/NavProgress";
import { Suspense } from "react";
import { cookies } from "next/headers";
import ClientTexts from "@/i18n/ClientTexts";
import { MODULE_COOKIE } from "@/i18n/module-words";
import { getLocale } from "next-intl/server";

// Paso M.0 · Letra Poppins en toda la app, guardada dentro del proyecto (src/app/fonts), igual que antes Plus Jakarta:
// no se baja de Google en cada deploy, así el build de Vercel nunca depende de internet.
// Jerarquía por peso: 300 lo secundario · 400 texto · 500 menús · 600/700 títulos y montos.
const poppins = localFont({
  src: [
    { path: "./fonts/Poppins-300.woff2", weight: "300", style: "normal" },
    { path: "./fonts/Poppins-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Poppins-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Poppins-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Poppins-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Poppins-800.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
  variable: "--font-poppins",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Sign in | BrightPro",
  description:
    "BrightPro: invoicing, van inventory and dispatch for field service companies.",
  manifest: "/pwa/app.json", // Paso 10.8c: ícono según ambiente (producción azul marino, beta blanco)
  
  appleWebApp: { capable: true, statusBarStyle: "default", title: "BrightPro" },
};

export const viewport: Viewport = {
  // 11 dic: en el celular las barras del teléfono (arriba la hora, abajo los botones) van en el azul marino de los botones.
  // En la computadora queda igual que antes.
  themeColor: [{ media: "(max-width: 1023px)", color: "#0b1f3a" }, { media: "(min-width: 1024px)", color: "#0f766e" }],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Paso 6.1: idioma de la persona (cookie / navegador). Los textos llegan a los componentes del navegador
  // por ClientTexts (un archivo por idioma que el navegador guarda; no van dentro de cada página).
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className={`${poppins.className} ${poppins.variable} bg-white text-slate-900 antialiased`}>
        <ClientTexts locale={locale} mod={cookies().get(MODULE_COOKIE)?.value}>
          <Suspense fallback={null}><NavProgress /></Suspense>
          <SplashScreen />
          <ConfirmHost />
          <InstallPrompt />
          {children}
          <DropdownRoom />
        </ClientTexts>
      </body>
    </html>
  );
}

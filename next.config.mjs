import createNextIntlPlugin from "next-intl/plugin";

// Paso 6.1: idioma inglés / español (sin /es en la URL; ver src/i18n/request.ts)
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Paso 6.22: imágenes servidas tal cual (sin el optimizador de Vercel). El plan gratis tiene un límite de
  // imágenes optimizadas al mes; al pasarlo, el logo salía roto (como en la pantalla de bienvenida).
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/manifest.json",
        headers: [
          { key: "Content-Type", value: "application/manifest+json" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);

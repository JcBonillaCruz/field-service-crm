import createNextIntlPlugin from "next-intl/plugin";

// Paso 6.1: idioma inglés / español (sin /es en la URL; ver src/i18n/request.ts)
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Paso 10: el menú "Pagos en línea" solo aparece donde el servidor tiene la llave de Stripe (no se expone la llave, solo "1")
  env: { NEXT_PUBLIC_ONLINE_PAY: process.env.STRIPE_SECRET_KEY ? "1" : "" },
  // Paso 6.22: imágenes servidas tal cual (sin el optimizador de Vercel). El plan gratis tiene un límite de
  // imágenes optimizadas al mes; al pasarlo, el logo salía roto (como en la pantalla de bienvenida).
  images: { unoptimized: true },
  // Paso 7.5b: pdf.js (vista previa del reporte) trae un require opcional de "canvas" que solo existe en Node
  webpack: (config) => { config.resolve.alias = { ...(config.resolve.alias ?? {}), canvas: false }; return config; },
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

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
  // Velocidad (10 dic): una pantalla que ya abriste se vuelve a mostrar al instante por 30 s (Atrás / Adelante / volver al menú).
  // Los datos siguen al día: al guardar algo o cuando llega un cambio (LiveSync) la pantalla se refresca sola.
  experimental: { staleTimes: { dynamic: 30, static: 60 } }, // static = pantallas precargadas al pasar el mouse
  // Paso 7.5b: pdf.js (vista previa del reporte) trae un require opcional de "canvas" que solo existe en Node
  webpack: (config) => { config.resolve.alias = { ...(config.resolve.alias ?? {}), canvas: false }; return config; },
  // Paso QR.7: el enlace corto del QR va en mayúsculas (código más simple = se lee de más lejos): /Q/CODIGO → /q/CODIGO
  async rewrites() {
    return [{ source: "/Q/:code", destination: "/q/:code" }];
  },
  // 26 dic 2026: los robots que buscan WordPress, .env, .git… reciben un archivo fijo, sin despertar el servidor (no gasta procesador)
  async redirects() {
    return ["/:a(wp-.*|wordpress|xmlrpc.*|cgi-bin|phpmyadmin|vendor|\\.env.*|\\.git.*|\\.aws.*)/:b*", "/:a*/:b(.*\\.(?:php|asp|aspx|jsp|cgi|bak|sql|env))"]
      .map((source) => ({ source, destination: "/bot.txt", permanent: true }));
  },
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

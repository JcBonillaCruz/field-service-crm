import createNextIntlPlugin from "next-intl/plugin";

// Paso 6.1: idioma inglés / español (sin /es en la URL; ver src/i18n/request.ts)
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// =====================================================================
// Paso S.2 (26 dic 2026) · Cabeceras de seguridad: qué puede cargar la app y quién puede meterla en un marco.
// Si algún día se agrega un servicio externo que el NAVEGADOR carga (script, imagen, marco…), se suma aquí.
// Los que solo llama el servidor (Resend, Google Places, Vision, clima, rutas) no van en esta lista.
// =====================================================================
const PREVIEW = process.env.VERCEL_ENV === "preview"; // barra de Vercel: solo en la beta, nunca en producción
const live = (x) => (PREVIEW ? ` ${x}` : "");
const csp = (frameAncestors) => [
  "default-src 'self'",
  // Stripe (pago con tarjeta) · Google (entrar con Google) · wasm: lector de códigos de barras y QR
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://js.stripe.com https://*.js.stripe.com https://accounts.google.com/gsi/client${live("https://vercel.live")}`,
  `style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style${live("https://vercel.live")}`,
  // Supabase (logos y fotos) · OpenStreetMap (mapas) · Google (foto de perfil)
  `img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org https://*.googleusercontent.com https://*.stripe.com${live("https://vercel.live https://vercel.com")}`,
  "media-src 'self' blob: https://*.supabase.co",
  `font-src 'self' data:${live("https://vercel.live https://assets.vercel.com")}`,
  `connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://accounts.google.com/gsi/${live("https://vercel.live wss://ws-us3.pusher.com")}`,
  // blob: = los PDF que se ven dentro de la app
  `frame-src 'self' blob: https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://accounts.google.com/gsi/${live("https://vercel.live")}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "form-action 'self'",
  `frame-ancestors ${frameAncestors}`,
  "base-uri 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");
const CSP_HEADER = "Content-Security-Policy"; // para solo avisar sin bloquear: "Content-Security-Policy-Report-Only"

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: 'camera=(self), microphone=(), geolocation=(self), usb=(), serial=(), hid=(), payment=(self "https://js.stripe.com")' },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

// Velocidad 5 (26 dic): llaves PÚBLICAS con las que Supabase firma las sesiones. Se leen al construir para que middleware.ts
// compruebe la sesión sin viajar a la base. Si no se pueden leer, o si un día cambian, la app las pide sola.
const authKeys = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(8000) })
  .then((r) => (r.ok ? r.json() : null)).then((j) => JSON.stringify(j?.keys ?? [])).catch(() => "[]");

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false, // no anunciar con qué está hecha la app
  // Paso 10: el menú "Pagos en línea" solo aparece donde el servidor tiene la llave de Stripe (no se expone la llave, solo "1")
  env: { NEXT_PUBLIC_ONLINE_PAY: process.env.STRIPE_SECRET_KEY ? "1" : "", BP_AUTH_KEYS: authKeys },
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
      { source: "/:path*", headers: securityHeaders },
      // Nadie puede meter la app en un marco (clickjacking)…
      { source: "/((?!book/).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: CSP_HEADER, value: csp("'none'") }] },
      // Paso M.5b: en su enlace, el cliente de una agencia puede contestar con su voz
      { source: "/client/:path*", headers: [{ key: "Permissions-Policy", value: 'camera=(self), microphone=(self), geolocation=(), usb=(), serial=(), hid=(), payment=()' }] },
      // …menos el formulario de reservas, que las empresas insertan en su propia página web
      { source: "/book/:path*", headers: [{ key: CSP_HEADER, value: csp("*") }] },
      // "allow-popups": con "same-origin" a secas se rompe Entrar con Google. /oauth (conector de Claude) y /book se abren desde otros sitios.
      { source: "/((?!book/|oauth/).*)", headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }] },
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

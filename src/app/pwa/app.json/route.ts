import { NextResponse } from "next/server";

// Paso 10.8c · Manifiesto de la app normal. Producción: ícono azul marino; beta (pruebas): ícono blanco.
export function GET() {
  const beta = /beta/i.test(process.env.NEXT_PUBLIC_APP_VERSION || "");
  const icon = beta ? "/icon" : "/icon-app-navy";
  return NextResponse.json({
    id: "/dashboard", name: "BrightPro", short_name: "BrightPro", description: "CRM for field service companies",
    start_url: "/app", scope: "/", display: "standalone", background_color: beta ? "#ffffff" : "#0b1f3a", theme_color: "#0b1f3a", // 11 dic: barras del teléfono en azul marino (app instalada en el celular)
    orientation: "portrait-primary",
    icons: [
      { src: `${icon}-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${icon}-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${icon}-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
}

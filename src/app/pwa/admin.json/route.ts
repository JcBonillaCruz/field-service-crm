import { NextResponse } from "next/server";

// Paso 10.8 · Manifiesto de la app "BrightPro Admin" (se instala aparte de la app normal)
export function GET() {
  const beta = /beta/i.test(process.env.NEXT_PUBLIC_APP_VERSION || "");
  const name = beta ? "BrightPro Admin Beta" : "BrightPro Admin";
  const icon = beta ? "/icon-admin-beta" : "/icon-admin";
  return NextResponse.json({
    id: "/admin", name, short_name: beta ? "Admin Beta" : "BP Admin", description: "BrightPro platform admin",
    start_url: "/admin", scope: "/admin", display: "standalone", background_color: beta ? "#34393f" : "#0a0a0c", theme_color: beta ? "#34393f" : "#0a0a0c",
    orientation: "portrait-primary",
    // Paso 10.8c: admin de producción en negro, admin de beta en gris oscuro (sin etiqueta, logo más grande)
    icons: [
      { src: `${icon}-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${icon}-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${icon}-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
}

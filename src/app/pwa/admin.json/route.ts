import { NextResponse } from "next/server";

// Paso 10.8 · Manifiesto de la app "BrightPro Admin" (se instala aparte de la app normal)
export function GET() {
  const beta = /beta/i.test(process.env.NEXT_PUBLIC_APP_VERSION || "");
  const name = beta ? "BrightPro Admin Beta" : "BrightPro Admin";
  return NextResponse.json({
    id: "/admin", name, short_name: beta ? "Admin Beta" : "BP Admin", description: "BrightPro platform admin",
    start_url: "/admin", scope: "/admin", display: "standalone", background_color: "#f6f7f9", theme_color: beta ? "#c2571f" : "#0b1f3a",
    orientation: "portrait-primary",
    icons: [
      { src: "/icon-admin-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-admin-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-admin-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
}

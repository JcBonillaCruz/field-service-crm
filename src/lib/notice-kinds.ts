// Paso 6.27 · Tipos de anuncio de BrightPro y sus colores (los usa el panel y la app)
export type NoticeKind = "notice" | "soon" | "offer" | "update";
export const KIND_STYLE: Record<NoticeKind, { tint: string; ink: string; line: string; icon: string }> = {
  notice: { tint: "#e9f1fb", ink: "#2f6db0", line: "#d3e3f6", icon: "bell" },
  soon: { tint: "#f3eefc", ink: "#6d4bb8", line: "#e2d8f6", icon: "clock" },
  offer: { tint: "#fdeee6", ink: "#c25a26", line: "#f6d6c4", icon: "receipt" },
  update: { tint: "#e2f3ef", ink: "#0f766e", line: "#c7e6de", icon: "sparkles" },
};

// Paso 10.4b · Íconos que el super admin puede escoger para un anuncio (trazo 24×24)
export const NOTICE_ICONS: Record<string, string> = {
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0",
  sparkles: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2zM19 3v4M21 5h-4",
  gift: "M3 11h18v10H3zM12 7v14M2 7h20v4H2zM12 7c-2.5-4-6.5-3-5.5 0M12 7c2.5-4 6.5-3 5.5 0",
  tag: "M3 12V3h9l9 9-9 9zM7.5 7.5h.01",
  rocket: "M5 15c-1 1-2 5-2 5s4-1 5-2M14 4c4 0 6 2 6 6l-7 7-6-6zM15 9h.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0M12 9v4M12 17h.01",
};
export const KIND_ICON: Record<NoticeKind, string> = { notice: "bell", soon: "clock", offer: "tag", update: "sparkles" };
// Colores rápidos que ofrece el editor (fondo · texto · botón); también se puede escribir cualquier color
export const BG_SWATCHES = ["#0b1f3a", "#0f766e", "#e8713a", "#6d4bb8", "#be185d", "#f3fbf8", "#fff7ed", "#ffffff"];
export const TEXT_SWATCHES = ["#ffffff", "#0b1f3a", "#fde68a"];
export const ACCENT_SWATCHES = ["#e8713a", "#14a39a", "#facc15", "#ffffff", "#0b1f3a"];
export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
// Texto del botón legible sobre su color
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.62 ? "#0b1f3a" : "#ffffff";
}

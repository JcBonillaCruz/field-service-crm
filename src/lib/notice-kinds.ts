// Paso 6.27 · Tipos de anuncio de BrightPro y sus colores (los usa el panel y la app)
export type NoticeKind = "notice" | "soon" | "offer" | "update";
export const KIND_STYLE: Record<NoticeKind, { tint: string; ink: string; line: string; icon: string }> = {
  notice: { tint: "#e9f1fb", ink: "#2f6db0", line: "#d3e3f6", icon: "bell" },
  soon: { tint: "#f3eefc", ink: "#6d4bb8", line: "#e2d8f6", icon: "clock" },
  offer: { tint: "#fdeee6", ink: "#c25a26", line: "#f6d6c4", icon: "receipt" },
  update: { tint: "#e2f3ef", ink: "#0f766e", line: "#c7e6de", icon: "sparkles" },
};

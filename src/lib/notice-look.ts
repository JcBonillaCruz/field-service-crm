import { KIND_ICON, KIND_STYLE, NOTICE_ICONS, NoticeKind, inkOn, isHex } from "@/lib/notice-kinds";

// Colores e ícono de un anuncio, iguales en la app, en el correo y en la vista previa
export type Look = { bg: string; ink: string; sub: string; accent: string; accentInk: string; chip: string; icon: string };
export function lookOf(n: { kind?: string | null; bg_color?: string | null; text_color?: string | null; accent_color?: string | null; icon?: string | null }): Look {
  const k = (n.kind && n.kind in KIND_STYLE ? n.kind : "notice") as NoticeKind;
  const base = KIND_STYLE[k];
  const bg = isHex(n.bg_color) ? n.bg_color : base.tint;
  const ink = isHex(n.text_color) ? n.text_color : isHex(n.bg_color) ? inkOn(n.bg_color) : base.ink;
  const accent = isHex(n.accent_color) ? n.accent_color : isHex(n.bg_color) ? "#e8713a" : base.ink;
  const dark = inkOn(bg) === "#ffffff";
  return { bg, ink, sub: dark ? "rgba(255,255,255,0.82)" : "#334155", accent, accentInk: inkOn(accent), chip: dark ? "rgba(255,255,255,0.16)" : "rgba(11,31,58,0.06)",
    icon: NOTICE_ICONS[n.icon && NOTICE_ICONS[n.icon] ? n.icon : KIND_ICON[k]] };
}

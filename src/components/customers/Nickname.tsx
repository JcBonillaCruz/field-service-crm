// Paso 8.1: apodo / descripción del cliente (ej. "el señor pelón")
// Va como "marca de agua": letra chiquita, gris muy suave, tal como se escribió y en una sola línea (se corta con "…")
export default function Nickname({ text, className = "" }: { text?: string | null; className?: string }) {
  if (!text?.trim()) return null;
  return (
    <span title={text} className={`block max-w-full truncate text-[11px] font-normal leading-4 tracking-normal text-[#a8b3c1] normal-case ${className}`}>
      {text.trim()}
    </span>
  );
}

// Paso 8.1: apodo / descripción del cliente (ej. "el señor pelón") — etiqueta suave para reconocerlo rápido
export default function Nickname({ text, className = "" }: { text?: string | null; className?: string }) {
  if (!text?.trim()) return null;
  return (
    <span title={text} className={`inline-flex max-w-full items-center gap-1 rounded-full bg-[#fdf3ea] px-2 py-0.5 text-[11.5px] font-medium leading-4 text-[#a9551f] ${className}`}>
      <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M3 10.6V4.5A1.5 1.5 0 0 1 4.5 3h6.1a1.5 1.5 0 0 1 1 .44l5 5a1.5 1.5 0 0 1 0 2.12l-6.1 6.1a1.5 1.5 0 0 1-2.12 0l-5-5A1.5 1.5 0 0 1 3 10.6z" strokeLinejoin="round" />
        <circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none" />
      </svg>
      <span className="truncate">{text}</span>
    </span>
  );
}

import AdminIcon from "@/components/admin/AdminIcon";

// Paso 6.27 · Piezas visuales del panel: tarjetas blancas, bordes finos, sube un poquito al pasar el mouse
const TONES = {
  navy: ["bg-[#eef1f5]", "text-[#334155]", "#334155"], teal: ["bg-[#e2f3ef]", "text-[#0f766e]", "#0f766e"],
  blue: ["bg-[#e9f1fb]", "text-[#2f6db0]", "#2f6db0"], orange: ["bg-[#fdeee6]", "text-[#c25a26]", "#c25a26"],
  purple: ["bg-[#f3eefc]", "text-[#6d4bb8]", "#6d4bb8"], red: ["bg-[#fdecec]", "text-[#c03434]", "#c03434"], amber: ["bg-amber-50", "text-amber-700", "#b45309"],
} as const;
export type Tone = keyof typeof TONES;

export function Spark({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null;
  const max = Math.max(...data, 1), min = Math.min(...data, 0);
  const pts = data.map((v, i) => `${2 + (i * 66) / (data.length - 1)},${20 - ((v - min) / (max - min || 1)) * 16}`).join(" ");
  return <svg width="70" height="22" viewBox="0 0 70 22" aria-hidden="true"><polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function Stat({ icon, label, value, tone = "navy", hint, spark, valueTone }: { icon: string; label: string; value: React.ReactNode; tone?: Tone; hint?: string; spark?: number[]; valueTone?: boolean }) {
  const c = TONES[tone];
  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-[#e6e9ed] bg-white p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgba(11,31,58,0.07)]">
      <div className="flex items-center gap-2.5">
        <span className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] ${c[0]} ${c[1]}`}><AdminIcon name={icon} size={18} /></span>
        <p className="text-[12.5px] font-semibold leading-tight text-[#5b6675]">{label}</p>
      </div>
      <p className={`text-[21px] font-extrabold tabular-nums leading-none ${valueTone ? c[1] : "text-[#0b1f3a]"}`}>{value}</p>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] text-[#5b6675]">{hint ?? ""}</span>
        {spark && <Spark data={spark} color={c[2]} />}
      </div>
    </div>
  );
}

export function Card({ title, icon, action, children, className = "" }: { title?: string; icon?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`overflow-hidden rounded-[14px] border border-[#e6e9ed] bg-white ${className}`}>
      {title && (
        <div className="flex items-center gap-2.5 border-b border-[#eef1f4] px-5 py-3.5">
          {icon && <AdminIcon name={icon} size={17} className="text-[#6b7583]" />}
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{title}</h2>
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-[240px] flex-1">
        <h1 className="text-[19px] lg:text-[21px] font-extrabold tracking-tight text-[#0b1f3a]">{title}</h1>
        {sub && <p className="mt-1 text-[14px] text-[#5b6675]">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export const btn = "inline-flex items-center gap-2 whitespace-nowrap rounded-[10px] border border-[#e1e5ea] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#0b1f3a] transition-transform hover:-translate-y-px hover:bg-[#fafbfc]";
export const btnPrimary = "inline-flex items-center gap-2 whitespace-nowrap rounded-[10px] bg-[#0f766e] px-4 py-2.5 text-[13px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#0c5f59] disabled:opacity-50";
export const btnSoft = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#e2f3ef] px-2.5 py-1.5 text-[12px] font-semibold text-[#0f766e] transition-colors hover:bg-[#cfece5]";

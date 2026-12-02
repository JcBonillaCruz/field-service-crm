import AdminIcon from "@/components/admin/AdminIcon";

// Paso 6.26 · Piezas visuales del panel (tarjetas claras, bordes finos)
export function Stat({ icon, label, value, tone = "navy", hint }: { icon: string; label: string; value: React.ReactNode; tone?: "navy" | "orange" | "teal" | "red" | "amber"; hint?: string }) {
  const c = { navy: ["bg-slate-100", "text-[#0b1f3a]"], orange: ["bg-[#fff1e8]", "text-[#c2571f]"], teal: ["bg-[#e9f7f4]", "text-[#0f766e]"], red: ["bg-red-50", "text-red-600"], amber: ["bg-amber-50", "text-amber-700"] }[tone];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-[0_6px_24px_rgba(15,40,60,0.06)]">
      <div className="flex items-center gap-3">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${c[0]} ${c[1]}`}><AdminIcon name={icon} size={18} /></span>
        <p className="text-[13px] font-medium text-slate-500">{label}</p>
      </div>
      <p className={`mt-3 text-[26px] font-semibold tabular-nums leading-none ${tone === "navy" ? "text-[#0b1f3a]" : c[1]}`}>{value}</p>
      {hint && <p className="mt-1.5 text-[12.5px] text-slate-400">{hint}</p>}
    </div>
  );
}

export function Card({ title, icon, action, children, className = "" }: { title?: string; icon?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white ${className}`}>
      {title && (
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-3.5">
          {icon && <AdminIcon name={icon} size={18} className="text-slate-400" />}
          <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{title}</h2>
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[1.7rem] font-semibold tracking-tight text-[#0b1f3a]">{title}</h1>
        {sub && <p className="mt-1 text-[14.5px] text-slate-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

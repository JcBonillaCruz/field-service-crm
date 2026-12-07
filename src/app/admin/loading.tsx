// Paso 10.7 · Se ve al instante mientras carga la siguiente pantalla del panel
export default function AdminLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="h-7 w-52 animate-pulse rounded-lg bg-slate-200/80" />
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" style={{ animationDelay: `${i * 70}ms` }} />)}
      </div>
      <div className="mt-4 h-80 animate-pulse rounded-2xl bg-white" />
    </div>
  );
}

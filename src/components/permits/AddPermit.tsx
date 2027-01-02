"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useCompanyModule } from "@/components/module-ctx";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { DEFAULT_KIND, newPermit, Permit } from "@/lib/permits";
import { usePermitText } from "@/components/permits/PermitBits";
import { PermitDialog } from "@/components/permits/PermitFlow";

// Agregar un permiso desde la lista: primero se escoge el trabajo (o el proyecto), luego sus datos.
// Nada se guarda hasta tocar Guardar.
type Opt = { key: string; job: string | null; project: string | null; name: string; sub: string; city: string | null };
type JobRow = { id: string; number: string; title: string | null; customer_name: string | null; site_address: { city?: string | null } | null; job_types: { name: string } | null };

export default function AddPermit({ companyId, taken, onDone, onToast }: { companyId: string; taken: Set<string>; onDone: () => void; onToast: (m: string, err?: boolean) => void }) {
  const { t } = usePermitText();
  const tc = useTranslations("common");
  const mod = useCompanyModule();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState<Opt[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Permit | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const s = q.replace(/[,()"\\%*]/g, " ").trim().replace(/\s+/g, " "); // sin signos que el buscador de la base lea como órdenes
    const timer = setTimeout(async () => {
      const sb = createClient(), like = `%${s}%`;
      let jobs = sb.from("jobs").select("id, number, title, customer_name, site_address, job_types ( name )").eq("company_id", companyId).is("cancelled_at", null).is("construction_project_id", null).order("created_at", { ascending: false }).limit(30);
      if (s) jobs = jobs.or(`customer_name.ilike."${like}",number.ilike."${like}",title.ilike."${like}",site_address->>city.ilike."${like}"`);
      let projects = sb.from("construction_projects").select("id, name").eq("company_id", companyId).in("status", ["active", "paused"]).order("created_at", { ascending: false }).limit(30);
      if (s) projects = projects.ilike("name", like);
      const [j, p] = await Promise.all([jobs, mod === "construction" ? projects : null]);
      if (!alive) return;
      setFailed(Boolean(j.error || p?.error));
      setOpts([
        ...(p?.data ?? []).map((r) => ({ key: `p${r.id}`, job: null, project: r.id as string, name: r.name as string, sub: t("project"), city: null })),
        ...((j.data ?? []) as unknown as JobRow[]).map((r) => ({ key: `j${r.id}`, job: r.id, project: null, name: r.customer_name || r.title || r.number, sub: [r.number, r.job_types?.name ?? r.title, r.site_address?.city].filter(Boolean).join(" · "), city: r.site_address?.city?.slice(0, 80) || null })),
      ]);
    }, s ? 250 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, q, companyId, mod]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { setOpen(false); setQ(""); setOpts(null); };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-11 shrink-0 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d]">+ {t("add")}</button>
      {open && !draft && (
        <PopLayer onClose={close} label={t("add")} className="items-center justify-center bg-[#0b1f3a]/45 p-4">
          <div className="flex h-[min(560px,86dvh)] w-full max-w-[500px] flex-col overflow-hidden rounded-3xl bg-white">
            <div className="p-5 pb-3">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div><h3 className="text-[20px] font-bold text-[#0b1f3a]">{t("add")}</h3><p className="text-[13.5px] text-slate-600">{t(mod === "construction" ? "pickProject" : "pickJob")}</p></div>
                <button type="button" onClick={close} aria-label={tc("close")} className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
              </div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pickSearch")} aria-label={t("pickSearch")} className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0b1f3a] focus:bg-white" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto border-t border-slate-200">
              {failed ? <p className="px-5 py-8 text-center text-[14px] text-slate-600">{t("ePick")}</p> : !opts ? <div className="h-full animate-pulse bg-slate-50" />
                : !opts.length ? <p className="px-5 py-8 text-center text-[14px] text-slate-600">{t(q.trim() ? "pickNone" : "pickEmpty")}</p> : (
                  <ul className="divide-y divide-slate-200">
                    {opts.map((o) => (
                      <li key={o.key}>
                        <button type="button" onClick={() => setDraft(newPermit({ company_id: companyId, job_id: o.job, project_id: o.project, kind: DEFAULT_KIND[mod] ?? "building", city: o.city }))} className="flex min-h-[60px] w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50">
                          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold text-[#0b1f3a]">{o.name}</span><span className="block truncate text-[13px] text-slate-600">{o.sub}</span></span>
                          {taken.has((o.job ?? o.project) as string) && <span className="shrink-0 whitespace-nowrap rounded-[10px] border border-[#e8713a] px-2 py-0.5 text-[12px] font-semibold text-[#a8470f]">{t("hasOne")}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          </div>
        </PopLayer>
      )}
      {draft && <PermitDialog p={draft} mode="edit" onClose={() => setDraft(null)} onDone={(m) => { setDraft(null); close(); onToast(m); onDone(); }} />}
    </>
  );
}

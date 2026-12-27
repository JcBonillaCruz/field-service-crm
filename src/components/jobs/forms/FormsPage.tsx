"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { askConfirm } from "@/lib/confirm";
import { JobType } from "@/lib/jobs";
import { FormDef } from "@/lib/job-forms";
import { FormChoice } from "@/lib/form-builder";
import { FormKindArt } from "@/components/jobs/forms/FormArt";
import FormBuilder from "@/components/jobs/forms/FormBuilder";
import { dropFormDef } from "@/components/jobs/forms/form-defs";
import { blankForm, editableOf, useFormChoices } from "@/components/jobs/forms/JobFormCard";

// Paso M.1b · Lista de formularios de la compañía (diseño aprobado)
export default function FormsPage({ companyId, types }: { companyId: string; types: JobType[] }) {
  const t = useTranslations("customForms");
  const tc = useTranslations("common");
  const router = useRouter();
  const forms = useFormChoices(companyId, types);
  const [build, setBuild] = useState<{ def: FormDef; usedBy: string[] } | null>(null);
  const [err, setErr] = useState("");
  const copy = (c: FormChoice) => { const d = editableOf(c); setBuild({ def: { ...d, id: "", base: null, name: t("copyOf", { name: c.name }).slice(0, 60) }, usedBy: [] }); };
  async function drop(c: FormChoice) {
    if (!c.def) return;
    const own = c.origin === "own";
    if (!(await askConfirm({ title: own ? t("delQ", { name: c.name }) : t("restoreQ"), message: own ? t("delMsg") : t("restoreMsg", { name: c.name }), confirmLabel: own ? tc("delete") : t("restore"), tone: "danger" }))) return;
    setErr((await dropFormDef(c.def)) ? t("eSave") : "");
    await forms.reload(); router.refresh();
  }
  const btn = "h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-[13.5px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a]";
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-[22px] font-bold text-[#0b1f3a]">{t("pageTitle")}</h1><p className="text-[14.5px] text-slate-600">{t("pageSub")}</p></div>
        <button type="button" onClick={() => setBuild({ def: blankForm(t("stepN", { n: 1 })), usedBy: [] })} className="h-11 rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white hover:bg-[#152b4d]">+ {t("newForm")}</button>
      </div>
      {err && <p role="alert" className="mb-3 rounded-lg bg-[#fff1f2] px-3 py-2 text-[13.5px] font-semibold text-[#be123c]">{err}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <p className="border-b border-slate-200 px-5 py-4 text-[14px] font-semibold text-[#0b1f3a]">{forms.ready ? t("count", { n: forms.choices.length }) : "…"}</p>
        {!forms.ready ? <div className="h-40 animate-pulse bg-slate-50" /> : (
          <ul className="divide-y divide-slate-200">
            {forms.choices.map((c) => (
              <li key={c.value} className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-5 py-4">
                <span className="flex min-w-[240px] flex-[3] items-center gap-4">
                  <FormKindArt kind={c.icon} size={42} className="shrink-0" />
                  <span className="min-w-0"><span className="block text-[15px] font-semibold text-[#0b1f3a]">{c.name}</span><span className="block text-[13px] text-slate-600">{t("meta", { steps: c.steps, questions: c.questions })}</span></span>
                </span>
                <span className={`min-w-0 flex-1 basis-40 text-[13px] text-slate-600 ${c.usedBy.length ? "" : "hidden lg:block"}`}>{c.usedBy.join(", ")}</span>
                <span className="w-28 text-[13px] font-semibold text-slate-700">{t(`o_${c.origin}`)}</span>
                <span className="flex gap-2 lg:w-[260px] lg:justify-end">
                  {c.def && <button type="button" onClick={() => drop(c)} className="h-10 rounded-xl px-3 text-[13.5px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-[#be123c]">{c.origin === "own" ? tc("delete") : t("restore")}</button>}
                  <button type="button" onClick={() => setBuild({ def: editableOf(c), usedBy: c.usedBy })} className={btn}>{t("edit")}</button>
                  <button type="button" onClick={() => copy(c)} className={btn}>{t("copy")}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {build && <FormBuilder companyId={companyId} initial={build.def} usedBy={build.usedBy} ranges={forms.ranges} backLabel={t("backList")} onClose={() => setBuild(null)} onSaved={async () => { await forms.reload(); setBuild(null); }} />}
    </div>
  );
}

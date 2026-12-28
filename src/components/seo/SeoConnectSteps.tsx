"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { accessHow, type Lang } from "@/lib/seo-portal";
import { Icon, PAGE, sCard, sPri, sSec, useCopy, useSeoToast } from "@/components/seo/SeoBits";
import { ToolLogo } from "@/components/seo/ConnectBits";
import { START, Step } from "@/components/seo/SeoConnect";

// Paso M.5c · Las conexiones gratis, paso a paso, con el mensaje listo para pedirle acceso al cliente
const HOW: Record<Lang, Record<"gsc" | "ga4", (mail: string) => string>> = {
  es: { gsc: (m) => accessHow("es", m).gsc.how.replace("completo", "completo o restringido"), ga4: (m) => `entra a Administrar, "Gestión de accesos de la propiedad", toca +, "Añadir usuarios", y agrega ${m} con el rol Lector.` },
  en: { gsc: (m) => accessHow("en", m).gsc.how.replace("full", "full or restricted"), ga4: (m) => `go to Admin, "Property access management", tap +, "Add users", and add ${m} with the Viewer role.` },
};
export default function SeoConnectSteps({ email, boss }: { email: string; boss: boolean }) {
  const t = useTranslations("seo.cx"), [toast, say] = useSeoToast(), copy = useCopy(say);
  const b = { b: (x: React.ReactNode) => <strong className="font-semibold">{x}</strong> };
  const msg = (s: "gsc" | "ga4", l: Lang) => { const name = accessHow(l, email)[s].name, how = HOW[l][s](email); return l === "es" ? `Hola, para ver cómo va tu página necesito que me des acceso a ${name}: ${how}\n\nEs solo para ver los datos. No me mandes contraseñas; me puedes quitar el acceso cuando quieras.` : `Hi, to see how your website is doing I need access to ${name}: ${how}\n\nIt's only to view the data. Please don't send any passwords; you can remove my access at any time.`; };
  const cardOf = (s: "gsc" | "ga4", steps: string[], q: string, a: string) => (
    <section className={`${sCard} px-5 py-[18px]`}>
      <div className="mb-5 flex items-center gap-3.5"><ToolLogo s={s} /><div><h2 className="text-[16px] font-semibold">{t(s)}</h2><p className="text-[13px] text-[#55657a]">{t(`st.${s}S`)}</p></div></div>
      <ol className="space-y-4">{steps.map((k, i) => <Step key={k} n={i + 1}>{t.rich(`st.${k}`, b)}</Step>)}</ol>
      <div className="mt-5 rounded-xl bg-[#f4f7f8] p-4 text-[13.5px] leading-relaxed"><h3 className="font-semibold">{t(`st.${q}`)}</h3><p>{t.rich(`st.${a}`, b)}</p><div className="mt-3 flex flex-wrap gap-2.5">{(["es", "en"] as const).map((l) => <button key={l} type="button" onClick={() => copy(msg(s, l))} className={`${sSec} max-sm:w-full`}><Icon n="copy" />{t(l === "es" ? "st.msgEs" : "st.msgEn")}</button>)}</div></div>
    </section>);
  return (
    <div className={PAGE}>
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3"><div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold tracking-tight">{t("st.title")}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{t("st.sub")}</p></div>
        <div className="flex gap-2.5 max-sm:w-full max-sm:flex-col"><Link prefetch={false} href="/dashboard/marketing/connections" className={sSec}><Icon n="left" />{t("st.back")}</Link>{boss && <a href={START} className={sPri}><Icon n="globe" />{t("connectG")}</a>}</div></header>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">{cardOf("gsc", ["g1", "g2", "g3", "g4"], "gQ", "gA")}{cardOf("ga4", ["a1", "a2", "a3"], "aQ", "aA")}</div>
      {toast}
    </div>
  );
}

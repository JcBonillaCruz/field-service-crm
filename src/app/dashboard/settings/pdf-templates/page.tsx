import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { SalesDoc, SalesLine, canManageSales } from "@/lib/sales";
import { sampleDoc } from "@/lib/sample-doc";
import { loadPrefs } from "@/lib/sales-server";
import NoAccess from "@/components/customers/NoAccess";
import TemplateGallery from "@/components/settings/TemplateGallery";
import { getLocale } from "next-intl/server";

// Galería de plantillas del PDF (página completa, no pop-up)
export default async function PdfTemplatesPage({ searchParams }: { searchParams: { for?: string; back?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageSales(current.role)) return <NoAccess />;
  const kind = searchParams.for === "quote" ? "quote" : "invoice";
  const [prefs, { data: last }] = await Promise.all([
    loadPrefs(supabase, current.id),
    supabase.from("sales_docs").select("*").eq("company_id", current.id).eq("kind", kind).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const es = (await getLocale()) === "es"; // Paso 6.2d: la muestra en el idioma de quien la ve
  let sample: SalesDoc; let lines: SalesLine[];
  if (last) {
    sample = last as SalesDoc;
    const { data } = await supabase.from("sales_lines").select("*").eq("doc_id", last.id).order("position").limit(6);
    lines = (data ?? []) as SalesLine[];
  } else {
    ({ sample, lines } = sampleDoc(current.id, kind, es));
  }
    const back = searchParams.back && searchParams.back.startsWith("/dashboard/") && !searchParams.back.startsWith("//") ? searchParams.back : null;
  return <TemplateGallery companyId={current.id} prefs={prefs} company={current.name} sample={sample} sampleLines={lines} back={back} kind={kind} />;
}

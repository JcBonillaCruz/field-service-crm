import { createClient } from "@/lib/supabase/server";
import { admin, pushToCompany } from "@/lib/push";
import { companyTz } from "@/lib/company-day";
import ReportViewer from "@/components/report/ReportViewer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Service report · Reporte de servicio", robots: { index: false, follow: false } };

type Payload = {
  job_number: string; customer_name: string; lang: "en" | "es"; created_at: string; file_path: string;
  company: { name: string } | null; logo_url: string | null; org_info: Record<string, string> | null; white_label: boolean; invoice_token: string | null;
};

// =====================================================================
// Paso 7.7 · Enlace público del reporte de servicio (no necesita cuenta).
// El cliente lo ve como hojas de papel, lo descarga o lo imprime. La primera vez que lo abre,
// queda "Visto" en el historial del reporte y le suena el teléfono a la oficina.
// =====================================================================
export default async function ReportPage({ params }: { params: { token: string } }) {
  const sb = createClient();
  const { data } = await sb.rpc("public_service_report", { tok: params.token });
  const p = data as Payload | null;
  if (!p) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-6 text-center">
        <div><p className="text-xl font-semibold text-[#0b1f3a]">This link isn&apos;t available · Este enlace no está disponible</p>
          <p className="mt-2 text-slate-500">Ask the company to send it again. · Pida a la compañía que se lo mande de nuevo.</p></div>
      </main>
    );
  }
  const { data: seen } = await sb.rpc("public_service_report_seen", { tok: params.token });
  const s = seen as { first: boolean; company_id: string; job_id: string; number: string; customer_name: string } | null;
  if (s?.first) {
    await pushToCompany(s.company_id, { title: `👀 ${s.customer_name} opened the service report`, body: `Service report for ${s.number} was opened.`, url: `/dashboard/jobs/${s.job_id}`, tag: `sr-${s.job_id}` }).catch(() => 0);
  }
  const es = p.lang === "es", tz = await companyTz(admin(), s?.company_id ?? "");
  const company = p.company?.name ?? "";
  const org = p.org_info ?? {};
  return (
    <main lang={p.lang} className="min-h-screen bg-[#eef1f4]">
      <ReportViewer token={params.token} lang={p.lang} company={company} logo={p.logo_url} number={p.job_number} customer={p.customer_name}
        date={new Date(p.created_at).toLocaleDateString(es ? "es-US" : "en-US", { month: "long", day: "numeric", year: "numeric", timeZone: tz })}
        phone={org.phone ?? null} email={org.email ?? null} invoiceToken={p.invoice_token} />
      {!p.white_label && <p className="pb-8 text-center text-xs text-slate-400">{es ? "Enviado con" : "Sent with"} <b className="text-[#0b1f3a]">Bright</b><b className="text-[#e8713a]">Pro</b></p>}
    </main>
  );
}

import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import SetPath from "@/components/SetPath";
import MyJobsPage from "@/app/dashboard/jobs/mine/page";
import NoCompanyWelcome from "@/components/NoCompanyWelcome";
import { getJobSettings, getSession } from "@/lib/session";
import HomeTabs from "@/components/home/HomeTabs";
import { FinancesTab, MarketingLazy } from "@/components/home/HomeLazy";
import JobsDashboard from "@/components/home/JobsDashboard";
import MonthReportCard from "@/components/home/MonthReportCard";
import { jobBasics } from "@/lib/jobs-basics";
import { loadHome } from "@/lib/home-server";
import { loadBoard } from "@/lib/ops-server";
import { DEFAULT_SETTINGS } from "@/lib/jobs";
import { canManageSales } from "@/lib/sales";
import { subsOn } from "@/lib/admin-data";
import SeoHome, { type SeoHomeData } from "@/components/seo/SeoHome";
import { dayKeyIn, safeTz } from "@/lib/finance-period";

export const dynamic = "force-dynamic";
const TRIAL_DAYS = 14;

// Inicio (Paso 5.3f): primero los trabajos y las alertas de todas las apps.
//   · Dashboard → dueño, manager y oficina
//   · Finances  → solo dueño y manager (el dashboard de finanzas de antes, tal cual)
//   · Ingresos dentro del Dashboard → dueño y manager (el manager ve el Home igual que el dueño, Paso 5.10f)
//   · "This month's report" dentro del Dashboard → dueño y manager (Paso 5.10e)
export default async function DashboardPage({ searchParams }: { searchParams?: { demo?: string } }) {
  const { supabase, current, firstName, companies, user } = await getSession();

  if (!current) {
    // ¿Lo invitaron a alguna compañía? (técnicos, oficina…) → se une en vez de crear una
    const { data: invites } = await supabase.rpc("my_pending_invites");
    return <NoCompanyWelcome firstName={firstName} invites={(invites ?? []) as { token: string; company_name: string; role: string; invited_by_name: string | null }[]} />;
  }

  // El técnico no ve finanzas: su inicio es Jobs (sus trabajos del día). My Van sigue en el menú de Inventory.
  // 2 ene 2027: se dibuja aquí mismo. Con redirect() el salto llegaba a media carga y el navegador enseñaba un error por un segundo.
  if (current.role === "technician") return <><SetPath to="/dashboard/jobs/mine" /><MyJobsPage /></>;

  const owner = current.role === "owner";
  const canFinance = owner || current.role === "manager";
  const canQuotes = canManageSales(current.role); // Paso 6.7: dueño, manager y oficina ven las cotizaciones en el Home

  // V.9 (26 dic): los ajustes ya los leyó el menú; con el "hoy" de la compañía, todo Inicio sale en UNA llamada.
  // Finanzas y marketing (lo pesado) los pide el navegador, y solo cuando se van a ver.
  const st = (await getJobSettings(current.id)).data as { timezone?: string | null; week_starts_on?: number | null } | null;
  const tz = safeTz(st?.timezone, headers().get("x-vercel-ip-timezone"));
  const today = dayKeyIn(tz)(new Date());
  const weekStartsOn = Number(st?.week_starts_on ?? DEFAULT_SETTINGS.week_starts_on) || 0;
  const agency = subsOn(current.industry) && canQuotes; // Paso M.5a: una agencia ve a sus clientes en lugar de Trabajos
  const [basics, home, board, seo] = await Promise.all([
    jobBasics(current.id),
    loadHome(supabase, current.id, { finance: canFinance, quotes: canQuotes, weekStartsOn, today }),
    agency ? null : loadBoard(supabase, current.id).catch(() => null),
    agency ? supabase.rpc("seo_clients_page", { p_company: current.id }).then((r) => (r.data ?? null) as SeoHomeData | null) : null,
  ]);
  const marketing = canFinance ? <MarketingLazy companyId={current.id} tz={tz} today={today} /> : null;
  const daysLeft = Math.max(0, TRIAL_DAYS - Math.floor((Date.now() - new Date(current.createdAt).getTime()) / 86400000));
  const companyIndex = Math.max(0, companies.indexOf(current));

  return (
    <HomeTabs
      firstName={firstName || "there"}
      companyId={current.id}
      companyName={current.name}
      companyIndex={companyIndex}
      canFinance={canFinance}
      canAddCustomer={canManageSales(current.role)}
      agency={agency}
      dashboard={
        <JobsDashboard
          companyId={current.id}
          team={basics.team}
          weekStartsOn={weekStartsOn}
          canSeePrice={canFinance}
          canQuotes={canQuotes}
          actor={user.fullName || user.email}
          revenue={home.revenue}
          monthReport={home.month ? <MonthReportCard data={home.month} compact /> : null}
          marketing={marketing}
          alerts={home.alerts}
          initial={board}
          clients={agency ? (seo && <SeoHome companyId={current.id} first={seo} />) : undefined}
        />
      }
      finances={canFinance ? (
        <FinancesTab firstName={firstName || "there"} companyId={current.id} companyName={current.name} companyIndex={companyIndex}
          industry={current.industry ?? "Business"} role={current.role} daysLeft={daysLeft} demo={searchParams?.demo === "1"} error={(await getTranslations("homeTabs"))("loadError")} />
      ) : null}
      financesExtra={marketing}
    />
  );
}

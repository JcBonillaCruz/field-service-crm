import { Suspense, cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import NoCompanyWelcome from "@/components/NoCompanyWelcome";
import { getSession } from "@/lib/session";
import Dashboard from "@/components/dashboard/Dashboard"; // finanzas en el celular (sin cambios)
import DesktopDashboard from "@/components/dashboard/DesktopDashboard"; // finanzas en la computadora (sin cambios)
import HomeTabs from "@/components/home/HomeTabs";
import JobsDashboard from "@/components/home/JobsDashboard";
import { loadDashboard } from "@/lib/dashboard-server";
import { loadJobBasics } from "@/lib/jobs-server";
import { buildRevenue, loadHomeAlerts } from "@/lib/home-dashboard";
import { canManageSales } from "@/lib/sales";
import MonthReportCard from "@/components/home/MonthReportCard";
import { loadMonthCard } from "@/lib/company-report-server";
import { dayKeyIn, safeTz } from "@/lib/finance-period";
import { headers } from "next/headers";
import MarketingRoi from "@/components/finances/MarketingRoi";
import { loadMarketingRaw } from "@/lib/marketing-roi-server";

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
  if (current.role === "technician") redirect("/dashboard/jobs/mine");

  const owner = current.role === "owner";
  const canFinance = owner || current.role === "manager";
  const canQuotes = canManageSales(current.role); // Paso 6.7: dueño, manager y oficina ven las cotizaciones en el Home

  // Los trabajos y, a la vez, el día de inicio de semana y la zona horaria de la compañía (para saber qué mes es "este mes")
  const basicsP = loadJobBasics(supabase, current.id);
  const ipTz = headers().get("x-vercel-ip-timezone");
  const [basics, alerts, dash, typeRows] = await Promise.all([
    basicsP,
    loadHomeAlerts(supabase, current.id, { finances: canFinance, inventory: true, quotes: canQuotes }).catch(() => []),
    canFinance ? loadDashboard(supabase, current.id).catch(() => null) : Promise.resolve(null),
    canFinance ? supabase.from("customers").select("customer_type").eq("company_id", current.id).eq("is_archived", false) : Promise.resolve({ data: [] }),
  ]);
  // Velocidad (10 dic): el reporte del mes y el retorno de marketing (los más pesados, varias consultas seguidas)
  // ya no detienen la pantalla: el inicio sale primero y estas dos tarjetas llegan solas en cuanto están listas.
  const tz = safeTz(basics.settings.timezone, ipTz);
  const today = dayKeyIn(tz)(new Date());
  // OJO (11 dic): la tarjeta de marketing sale en dos pestañas (Dashboard y Finanzas). Cada pestaña necesita su PROPIA
  // copia: pasar la misma tarjeta en streaming a dos lugares rompía la app al tocar Finanzas/Ayuda en el celular.
  // La consulta se hace una sola vez igual (React cache en marketingData).
  const makeMarketing = () => canFinance ? (
    <Suspense fallback={<CardSkeleton />}>
      <MarketingSlot supabase={supabase} companyId={current.id} tz={tz} today={today} />
    </Suspense>
  ) : null;
  const monthReport = canFinance ? (
    <Suspense fallback={<CardSkeleton />}>
      <MonthSlot supabase={supabase} companyId={current.id} weekStartsOn={basics.settings.week_starts_on} today={today} />
    </Suspense>
  ) : null;
  const rows = (typeRows.data ?? []) as { customer_type: string | null }[];
  const counts = {
    total: rows.length,
    commercial: rows.filter((r) => r.customer_type === "commercial").length,
    residential: rows.filter((r) => r.customer_type === "residential").length,
  };
  const daysLeft = Math.max(0, TRIAL_DAYS - Math.floor((Date.now() - new Date(current.createdAt).getTime()) / 86400000));
  const companyIndex = Math.max(0, companies.indexOf(current));
  const weekStartsOn = basics.settings.week_starts_on;

  return (
    <HomeTabs
      firstName={firstName || "there"}
      companyId={current.id}
      companyName={current.name}
      companyIndex={companyIndex}
      canFinance={canFinance}
      canAddCustomer={canManageSales(current.role)}
      dashboard={
        <JobsDashboard
          companyId={current.id}
          team={basics.team}
          weekStartsOn={weekStartsOn}
          canSeePrice={canFinance}
          canQuotes={canQuotes}
          actor={user.fullName || user.email}
          revenue={canFinance && dash ? buildRevenue(dash.data, weekStartsOn) : null}
          monthReport={monthReport}
          marketing={makeMarketing()}
          alerts={alerts}
        />
      }
      financesDesktop={canFinance ? (
        <DesktopDashboard firstName={firstName || "there"} companyId={current.id} companyName={current.name} companyIndex={companyIndex}
          demo={searchParams?.demo === "1"} real={dash?.data ?? null} stats={dash?.mobile ?? null} embedded />
      ) : null}
      financesExtra={makeMarketing()}
      financesMobile={canFinance ? (
        <Dashboard firstName={firstName ?? "there"} companyName={current.name} industry={current.industry ?? "Business"} role={current.role}
          counts={counts} daysLeft={daysLeft} stats={dash?.mobile ?? null} embedded />
      ) : null}
    />
  );
}

// ---------------------------------------------------------------------
// Tarjetas que llegan solas (streaming): cada una espera sus datos sin detener el resto del inicio.
// React cache: la tarjeta de marketing sale en dos pestañas (Dashboard y Finanzas) y se consulta una sola vez.
// ---------------------------------------------------------------------
const marketingData = cache((supabase: SupabaseClient, companyId: string, from: string, to: string, tz: string) => loadMarketingRaw(supabase, companyId, from, to, tz));

async function MarketingSlot({ supabase, companyId, tz, today }: { supabase: SupabaseClient; companyId: string; tz: string; today: string }) {
  const w = cardWindow(today);
  const raw = await marketingData(supabase, companyId, w.from, w.to, tz).catch(() => null);
  return raw ? <MarketingRoi raw={raw} today={today} /> : null;
}

async function MonthSlot({ supabase, companyId, weekStartsOn, today }: { supabase: SupabaseClient; companyId: string; weekStartsOn: number; today: string }) {
  const month = await loadMonthCard(supabase, companyId, weekStartsOn, today).catch(() => null);
  return month ? <MonthReportCard data={month} compact /> : null;
}

// Lo mismo que cardWindow de MarketingRoi (ese archivo es del navegador: aquí, en el servidor, no se puede llamar)
// Desde el inicio de los últimos 12 meses (o del año, lo que sea antes) hasta hoy.
function cardWindow(today: string) {
  const [y, m] = today.split("-").map(Number);
  const iso = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  const d = new Date(Date.UTC(y, m - 1 - 11, 1));
  const twelve = iso(d.getUTCFullYear(), d.getUTCMonth() + 1);
  return { from: [twelve, iso(y, 1)].sort()[0], to: today };
}

function CardSkeleton() {
  return <div aria-hidden="true" className="h-28 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />;
}

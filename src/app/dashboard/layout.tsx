import { Suspense } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import AppShell from "@/components/AppShell";
import { getSession } from "@/lib/session";
import LocationPinger from "@/components/jobs/tech/LocationPinger";
import LanguageSync from "@/components/LanguageSync";
import { StatusColorsProvider } from "@/components/StatusColors";
import type { StoredPalette } from "@/lib/status-colors";
import NewJobHost from "@/components/jobs/NewJobHost";
import LeadAlert from "@/components/jobs/leads/LeadAlert";
import RescheduleAlert from "@/components/jobs/RescheduleAlert";
import PaymentAlert from "@/components/sales/PaymentAlert";
import LiveSync from "@/components/LiveSync";
import TourHost from "@/components/help/TourHost";
import { canManageJobs } from "@/lib/jobs";
import { canManageSales } from "@/lib/sales";
import { Billing, accessOf, blocked } from "@/lib/billing";
import { isPlatformAdmin, platformSettings } from "@/lib/platform";
import PlanLock from "@/components/billing/PlanLock";
import BillingToast from "@/components/billing/BillingToast";
import { autoPayFor } from "@/lib/bp-billing";
import { pickerFor } from "@/lib/billing-data";
import { admin } from "@/lib/push";
import { stripeReady } from "@/lib/stripe";
import Maintenance from "@/components/billing/Maintenance";
import PlanBanner from "@/components/billing/PlanBanner";
import NoticeBar, { type Notice } from "@/components/billing/NoticeBar";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, companies, current, language } = await getSession();
  // Paso 6.4: colores por estado de la compañía. Si la columna aún no existe (falta el SQL), se usan los de fábrica.
  let stored: StoredPalette = null;
  if (current) {
    const { data, error } = await supabase.from("job_settings").select("status_colors").eq("company_id", current.id).maybeSingle();
    if (!error) stored = ((data as { status_colors?: StoredPalette } | null)?.status_colors ?? null);
  }
  // Paso 6.25: acceso de cada empresa (prueba / plan / bloqueo a medianoche) y modo mantenimiento
  const ids = companies.map((c) => c.id);
  const [{ data: bills }, settings, isAdmin] = await Promise.all([
    ids.length ? supabase.from("company_billing").select("company_id, plan, access_until, suspended, suspended_reason, founder, notes").in("company_id", ids) : Promise.resolve({ data: [] as Billing[] }),
    platformSettings(),
    isPlatformAdmin(user.email),
  ]);
  const billOf = (id: string) => ((bills ?? []) as Billing[]).find((b) => b.company_id === id) ?? null;
  // El superusuario sin empresa propia va directo a su panel (no al asistente de "crea tu empresa")
  if (isAdmin && companies.length === 0) redirect("/admin");
  if (settings.maintenance && !isAdmin) return <Maintenance message={settings.maintenance_msg} />;
  const access = current ? accessOf(billOf(current.id)) : null;
  // Paso 10.4: pago con tarjeta (cobro automático) si el servidor tiene Stripe; estado del cobro de esta empresa
  const card = stripeReady();
  const canPay = Boolean(current && (current.role === "owner" || current.role === "manager"));
  const auto = current && card && canPay && access?.state !== "courtesy" ? await autoPayFor(supabase, current.id) : null;
  // Paso 10.4b: con la cuenta bloqueada, el dueño o gerente sí puede entrar a Facturación (cambiar la tarjeta, pagar)
  const inBilling = (headers().get("x-bp-path") || "").startsWith("/dashboard/billing");
  if (current && access && blocked(access) && !isAdmin && !(inBilling && canPay)) {
    const others = companies.filter((c) => c.id !== current.id && !blocked(accessOf(billOf(c.id)))).map((c) => ({ id: c.id, name: c.name }));
    const db = card && canPay ? admin() : null;
    const picker = db ? await pickerFor(db, current.id).catch(() => null) : null;
    return <PlanLock access={access} settings={settings} companyName={current.name} isOwner={canPay} others={others} card={card} auto={auto} picker={picker} />;
  }
  // Paso 6.26: avisos de BrightPro para esta empresa (o para todas) que el usuario no ha cerrado
  let notices: Notice[] = [];
  if (current) {
    const [{ data: ns }, { data: ds }] = await Promise.all([
      supabase.from("platform_notices").select("id, title, body, tone, company_id, kind, placement, countdown, cta_label, cta_url, video_url, expires_at, bg_color, text_color, accent_color, icon, image_url, repeat_daily")
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order("created_at", { ascending: false }).limit(10),
      supabase.from("platform_notice_dismissals").select("notice_id, created_at").eq("user_id", user.id),
    ]);
    // Paso 10.4b: un anuncio "diario" que se cerró ayer vuelve a salir hoy (día de Dallas)
    const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
    const today = day(new Date().toISOString());
    const closed = new Map(((ds ?? []) as { notice_id: string; created_at: string }[]).map((d) => [d.notice_id, d.created_at]));
    notices = ((ns ?? []) as (Notice & { company_id: string | null; repeat_daily?: boolean | null })[])
      .filter((n) => { const c = closed.get(n.id); return !c || (n.repeat_daily && day(c) !== today); })
      .filter((n) => n.company_id === null || n.company_id === current.id).slice(0, 5);
  }
  const pay = { prices: settings.prices, phone: settings.pay_phone, methods: settings.pay_methods, card, auto };

  // Paso 10k: el tour sale solo una vez por persona (se guarda en su perfil): dueño o gerente de una empresa con menos de 14 días
  let tourAuto = Boolean(current && (current.role === "owner" || current.role === "manager") && Date.now() - new Date(current.createdAt).getTime() < 14 * 864e5);
  if (tourAuto) {
    const { data: prof, error: profErr } = await supabase.from("profiles").select("tour_done_at").eq("id", user.id).maybeSingle();
    tourAuto = !profErr && !prof?.tour_done_at;
  }

  return (
    <AppShell user={user} companies={companies} currentId={current?.id ?? null} access={access} pay={pay} isAdmin={isAdmin}>
      <NoticeBar notices={notices} />
      {access && current && <PlanBanner access={access} canPay={canPay} phone={settings.pay_phone} company={current.name} auto={auto} />}
      {canPay && <Suspense fallback={null}><BillingToast /></Suspense>}
      <StatusColorsProvider stored={stored}>
        {children}
      </StatusColorsProvider>
      {/* Paso 5.9: comparte la ubicación solo con el día iniciado (no pinta nada) */}
      {current && <LocationPinger companyId={current.id} />}
      {/* Paso 6.5b: todos los "+ New job" abren el modal grande (Job / Quote / Time off) */}
      {/* Paso 9.3: "Te cayó un nuevo lead" (ventana flotante para dueño, gerente y oficina) */}
      {current && canManageJobs(current.role) && <LeadAlert companyId={current.id} />}
      {/* Paso 11.2: "Cliente pidió reagendar" (arriba a la derecha) con Aceptar fecha / Llamar / Otra hora */}
      {current && canManageJobs(current.role) && <RescheduleAlert companyId={current.id} />}
      {/* Paso 10h: "Entró un nuevo pago" / "El cliente dice que ya pagó" (verde con $, arriba al centro, en todas las pantallas) */}
      {current && canManageSales(current.role) && <PaymentAlert companyId={current.id} />}
      {current && <LiveSync companyId={current.id} />}
      {current && canManageJobs(current.role) && <NewJobHost companyId={current.id} canQuote={canManageSales(current.role)} />}
      {/* Paso 10j: tour guiado en vivo (desde Ayuda; solo una vez y sola para empresas nuevas de dueño o gerente) */}
      {current && <TourHost autoStart={tourAuto} />}
      {/* Paso 6.1: en un aparato nuevo copia el idioma guardado en el perfil */}
      <LanguageSync saved={language} />
    </AppShell>
  );
}

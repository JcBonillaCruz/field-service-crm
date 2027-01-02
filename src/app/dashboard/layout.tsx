import { brandRow } from "@/lib/white-label";
import BrandFlag from "@/components/BrandFlag";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { THEME_COOKIE, readTheme } from "@/lib/theme";
import AppShell from "@/components/AppShell";
import { getJobSettings, getSession } from "@/lib/session";
import { cached } from "@/lib/data-cache";
import LocationPinger from "@/components/jobs/tech/LocationPinger";
import LanguageSync from "@/components/LanguageSync";
import { StatusColorsProvider } from "@/components/StatusColors";
import type { StoredPalette } from "@/lib/status-colors";
import { moduleOf } from "@/lib/admin-data";
import { canManageCustomers } from "@/lib/customers";
import NewCustomerHost from "@/components/customers/NewCustomerHost";
import NewJobHost from "@/components/jobs/NewJobHost";
import LeadAlert from "@/components/jobs/leads/LeadAlert";
import RescheduleAlert from "@/components/jobs/RescheduleAlert";
import PaymentAlert from "@/components/sales/PaymentAlert";
import LiveSync from "@/components/LiveSync";
import HoverPrefetch from "@/components/HoverPrefetch";
import TourHost from "@/components/help/TourHost";
import { canManageJobs } from "@/lib/jobs";
import { canManageSales, nowIn } from "@/lib/sales";
import { safeTz } from "@/lib/finance-period";
import { ClockProvider } from "@/components/Clock";
import { getLocale } from "next-intl/server";
import ReadOnlyGate from "@/components/billing/ReadOnlyGate";
import { Billing, accessOf, blocked, lastDay } from "@/lib/billing";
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
import PanelOnly from "@/components/auth/PanelOnly";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, companies, current, language } = await getSession();
  // Velocidad (10 dic): TODO lo que el panel necesita sale en UNA sola tanda en paralelo.
  // Antes eran 5 tandas una detrás de otra (colores → planes → cobro automático → avisos → tour) y cada tanda esperaba a la anterior.
  const ids = companies.map((c) => c.id);
  const mine = companies.filter((c) => c.role === "owner").map((c) => c.id);
  const canPay = Boolean(current && (current.role === "owner" || current.role === "manager"));
  const card = stripeReady();
  const mayTour = Boolean(current && (current.role === "owner" || current.role === "manager") && Date.now() - new Date(current.createdAt).getTime() < 14 * 864e5);
  const nowIso = new Date().toISOString();
  const themeCookie = cookies().get(THEME_COOKIE)?.value;
  const [colors, { data: bills }, settings, isAdmin, autoRaw, ns, ds, prof, themeRow, brand] = await Promise.all([
    // Paso 6.4: colores por estado de la compañía. Si la columna aún no existe (falta el SQL), se usan los de fábrica.
    current ? getJobSettings(current.id) : Promise.resolve({ data: null, error: null }),
    // Paso 6.25: acceso de cada empresa (prueba / plan / bloqueo a medianoche) y modo mantenimiento
    ids.length ? supabase.from("company_access").select("company_id, plan, access_until, suspended, suspended_reason, founder, notes").in("company_id", ids) : Promise.resolve({ data: [] as Billing[] }),
    // Ajustes de la plataforma y "¿es superusuario?": casi nunca cambian → caché corta del servidor
    cached(["platform-settings"], ["platform"], 60, () => platformSettings()),
    cached(["platform-admin", (user.email || "").toLowerCase()], ["platform"], 300, () => isPlatformAdmin(user.email)),
    // Paso 10.4: estado del cobro automático (se usa solo si aplica, ver abajo)
    current && card && canPay ? autoPayFor(supabase, current.id) : Promise.resolve(null),
    // Paso 6.26: avisos de BrightPro para esta empresa (o para todas) que el usuario no ha cerrado
    current ? supabase.from("platform_notices").select("id, title, body, tone, company_id, kind, placement, countdown, cta_label, cta_url, video_url, expires_at, bg_color, text_color, accent_color, icon, image_url, repeat_daily")
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`).order("created_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    current ? supabase.from("platform_notice_dismissals").select("notice_id, created_at").eq("user_id", user.id) : Promise.resolve({ data: [] }),
    // Paso 10k: el tour sale solo una vez por persona (se guarda en su perfil)
    mayTour ? supabase.from("profiles").select("tour_done_at").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    // Paso M.1b: aparato sin cookie de tema → el que la persona guardó en su perfil
    themeCookie ? Promise.resolve({ data: null }) : supabase.from("profiles").select("theme").eq("id", user.id).maybeSingle(),
    current ? brandRow(supabase, current.id).catch(() => ({ data: null })) : Promise.resolve({ data: null }), // Paso P.2
  ]);
  const savedTheme = themeCookie ?? (themeRow.data as { theme?: string } | null)?.theme;
  const theme = readTheme(savedTheme);
  const stored: StoredPalette = colors && !colors.error ? ((colors.data as { status_colors?: StoredPalette } | null)?.status_colors ?? null) : null;
  const billOf = (id: string) => ((bills ?? []) as Billing[]).find((b) => b.company_id === id) ?? null;
  // Paso S.1 (seguridad): la cuenta del panel (sin empresa propia) NO entra a la app normal ni pasa al panel desde aquí.
  // Antes saltaba a /admin con la sesión normal y el panel quedaba abierto aunque se cerrara su sesión.
  // Ahora se cierra esa sesión normal en este aparato y se ofrece entrar al panel por su propio inicio de sesión.
  if (isAdmin && companies.length === 0) return <PanelOnly />;
  if (settings.maintenance && !isAdmin) return <Maintenance message={settings.maintenance_msg} />;
  const bill = current ? billOf(current.id) : null;
  const access = current ? accessOf(bill ? { ...bill, created_at: current.createdAt } : null) : null;
  const auto = access?.state !== "courtesy" ? autoRaw : null;
  // Paso 10.4b: con la cuenta bloqueada, el dueño o gerente sí puede entrar a Facturación (cambiar la tarjeta, pagar)
  const inBilling = (headers().get("x-bp-path") || "").startsWith("/dashboard/billing");
  // Paso N.2: prueba o plan vencido → se ve todo y se puede descargar, pero no agregar ni cambiar. Solo la cuenta pausada por BrightPro se cierra.
  const readOnly = Boolean(current && access?.state === "expired" && !isAdmin);
  const roPicker = readOnly && card && canPay ? await (async () => { const db = admin(); return db ? pickerFor(db, current!.id, mine).catch(() => null) : null; })() : null;
  if (current && access && blocked(access) && !readOnly && !isAdmin && !(inBilling && canPay)) {
    const others = companies.filter((c) => c.id !== current.id && !blocked(accessOf(billOf(c.id)))).map((c) => ({ id: c.id, name: c.name }));
    const db = card && canPay ? admin() : null;
    const picker = db ? await pickerFor(db, current.id, mine).catch(() => null) : null;
    return <PlanLock access={access} settings={settings} companyName={current.name} isOwner={canPay} others={others} card={card} auto={auto} picker={picker} />;
  }
  let notices: Notice[] = [];
  if (current) {
    // Paso 10.4b: un anuncio "diario" que se cerró ayer vuelve a salir hoy (día de Dallas)
    const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
    const today = day(nowIso);
    const closed = new Map(((ds.data ?? []) as { notice_id: string; created_at: string }[]).map((d) => [d.notice_id, d.created_at]));
    notices = ((ns.data ?? []) as (Notice & { company_id: string | null; repeat_daily?: boolean | null })[])
      .filter((n) => { const c = closed.get(n.id); return !c || (n.repeat_daily && day(c) !== today); })
      .filter((n) => n.company_id === null || n.company_id === current.id).slice(0, 5);
  }
  const pay = { prices: settings.prices, phone: settings.pay_phone, methods: settings.pay_methods, card, auto };

  const tourAuto = mayTour && !prof.error && !(prof.data as { tour_done_at?: string | null } | null)?.tour_done_at;

  return (
    <ClockProvider now={nowIn(safeTz((colors.data as { timezone?: string | null } | null)?.timezone, headers().get("x-vercel-ip-timezone")))}>
    <AppShell user={user} companies={companies} currentId={current?.id ?? null} access={access} pay={pay} isAdmin={isAdmin} theme={theme} themeSaved={Boolean(themeCookie)}>
      <NoticeBar notices={notices} />
      {readOnly && access && <ReadOnlyGate unpaid={Boolean(access.unpaid)} date={access.until ? lastDay(access.until, await getLocale()) : ""} trial={access.plan === "trial" || access.plan === "beta"} canPay={canPay} picker={roPicker} phone={settings.pay_phone} methods={settings.pay_methods} />}
      {!readOnly && access && current && <PlanBanner access={access} canPay={canPay} phone={settings.pay_phone} company={current.name} auto={auto} />}
      {canPay && <Suspense fallback={null}><BillingToast /></Suspense>}
      <StatusColorsProvider stored={stored}>
        {children}
      </StatusColorsProvider>
      {/* Paso 5.9: comparte la ubicación solo con el día iniciado (no pinta nada) */}
      {current && !readOnly && <LocationPinger companyId={current.id} />}
      {/* Paso 6.5b: todos los "+ New job" abren el modal grande (Job / Quote / Time off) */}
      {/* Paso 9.3: "Te cayó un nuevo lead" (ventana flotante para dueño, gerente y oficina) */}
      {current && canManageJobs(current.role) && <LeadAlert companyId={current.id} />}
      {/* Paso 11.2: "Cliente pidió reagendar" (arriba a la derecha) con Aceptar fecha / Llamar / Otra hora */}
      {current && canManageJobs(current.role) && <RescheduleAlert companyId={current.id} />}
      {/* Paso 10h: "Entró un nuevo pago" / "El cliente dice que ya pagó" (verde con $, arriba al centro, en todas las pantallas) */}
      {current && canManageSales(current.role) && <PaymentAlert companyId={current.id} />}
      <BrandFlag hide={Boolean(brand.data?.white_label)} />
      {current && <LiveSync companyId={current.id} />}
      {/* Velocidad (10 dic): las pantallas se piden al pasar el mouse / al tocar, antes del clic */}
      {current && <HoverPrefetch companyId={current.id} />}
      {current && canManageJobs(current.role) && <NewJobHost companyId={current.id} canQuote={canManageSales(current.role)} pool={moduleOf(current.industry) === "pool"} actor={user.fullName || user.email || ""} />}
      {/* 2 ene 2027: en computadora, cliente nuevo siempre abre en ventana flotante */}
      {current && canManageCustomers(current.role) && <NewCustomerHost companyId={current.id} />}
      {/* Paso 10j: tour guiado en vivo (desde Ayuda; solo una vez y sola para empresas nuevas de dueño o gerente) */}
      {current && <TourHost autoStart={tourAuto && !readOnly} />}
      {/* Paso 6.1: en un aparato nuevo copia el idioma guardado en el perfil */}
      <LanguageSync saved={language} />
    </AppShell>
    </ClockProvider>
  );
}

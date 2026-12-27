import { unstable_cache } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getJobSettings, getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { JobInfo, VisitInfo, admin, brandOf, pushToUsers } from "@/lib/jobs-notify";
import { sendCustomerNotice } from "@/lib/customer-notices";
import { dayKeyIn, isIsoDay, safeTz } from "@/lib/finance-period";
import { geocodeLine } from "@/lib/geocode-server";
import type { WxPlace } from "@/lib/weather";
import { weatherFor } from "@/lib/weather-server";
import type { Moved } from "@/lib/pool-routes";
import { appOrigin } from "@/lib/team";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// =====================================================================
// Paso M.3c · Rutas de albercas
//  GET                        → el tiempo ahora, alertas y lluvia por día, aparte para que la pantalla nunca lo espere
//  POST { action: "move" }    → mueve las paradas (todas o ninguna) y avisa a los técnicos y, si se pide, a los clientes
//  POST { action: "missed" }  → aviso de "No se pudo hacer" al cliente y a la oficina (una sola vez por visita)
// =====================================================================
const UUID = /^[0-9a-f-]{36}$/i;
const ids = (x: unknown, max: number) => (Array.isArray(x) ? x : []).filter((v): v is string => typeof v === "string" && UUID.test(v)).slice(0, max);
const JOB = "id, company_id, number, title, customer_id, customer_name, customer_phone, site_address";
const VIS = "id, visit_no, starts_at, ends_at, arrival_window_min, job_id";

const addressPoint = unstable_cache(async (line: string) => { const h = await geocodeLine(line); if (h === "fail") throw new Error("geo"); return h; }, ["pool-wx-place"], { revalidate: 604800 });

export async function GET(request: NextRequest) {
  const { supabase, current } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { data } = await getJobSettings(current.id);
  const s = data as { route_shop_lat: number | null; route_shop_lng: number | null; day_start: string | null; day_end: string | null } | null;
  // ¿De dónde? El taller; si no hay, la dirección de la compañía, la de un cliente o, al final, la ciudad de la conexión. Así siempre sale algo.
  let at: { lat: number; lng: number; src: WxPlace } | null = s?.route_shop_lat != null && s.route_shop_lng != null ? { lat: Number(s.route_shop_lat), lng: Number(s.route_shop_lng), src: "shop" } : null;
  if (!at) {
    const [{ data: c }, { data: a }] = await Promise.all([supabase.from("companies").select("address").eq("id", current.id).maybeSingle(),
      supabase.from("customer_addresses").select("lat, lng").eq("company_id", current.id).not("lat", "is", null).limit(1).maybeSingle()]);
    const h = c?.address ? await addressPoint(String(c.address)).catch(() => null) : null;
    if (h) at = { ...h, src: "company" };
    else if (a?.lat != null && a.lng != null) at = { lat: Number(a.lat), lng: Number(a.lng), src: "customer" };
    else {
      const lat = Number(request.headers.get("x-vercel-ip-latitude") || NaN), lng = Number(request.headers.get("x-vercel-ip-longitude") || NaN);
      if (Number.isFinite(lat) && Number.isFinite(lng)) at = { lat, lng, src: "connection" };
    }
  }
  if (!at) return NextResponse.json({ weather: null, why: "place" });
  const w = await weatherFor(at.lat, at.lng, Number(String(s?.day_start ?? "07").slice(0, 2)), Number(String(s?.day_end ?? "19").slice(0, 2)));
  return NextResponse.json({ weather: w ? { ...w, src: at.src } : null, why: w ? null : "down" });
}

export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const db = admin();
  const origin = appOrigin(request.headers.get("origin") || `https://${request.headers.get("host")}`);

  if (b.action === "move") {
    if (!canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const visits = ids(b.visits, 200), techs = ids(b.techs, 60);
    if (!visits.length || !isIsoDay(b.day)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const { data, error } = await supabase.rpc("pool_route_move", { p_company: current.id, p_visits: visits, p_to_day: b.day, p_techs: techs.length ? techs : null, p_reason: b.reason, p_note: typeof b.note === "string" ? b.note : null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    const moved = data as Moved[];
    const out = { ok: true, moved: moved.length, customers: 0, noEmail: 0, failed: 0 };
    if (!db) return NextResponse.json({ ...out, failed: b.notify === true ? moved.length : 0 });
    // Lo que sigue son avisos: si algo falla, la ruta ya quedó movida
    try {
      const brand = await brandOf(db, current.id), key = dayKeyIn(safeTz(brand.timezone));
      const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "numeric", day: "numeric" });
      const lines = new Map<string, Set<string>>();
      const add = (u: string | null, l: string) => { if (u && u !== user.id) lines.set(u, (lines.get(u) ?? new Set()).add(l)); };
      const n = (f: (m: Moved) => boolean) => moved.filter(f).length;
      for (const m of moved) {
        const was = key(m.was);
        if (m.tech === m.was_tech) add(m.tech, `${n((x) => x.tech === m.tech && x.was_tech === m.tech && key(x.was) === was)} stops moved from ${nice(was)} to ${nice(b.day as string)}.`);
        else { add(m.was_tech, `${n((x) => x.was_tech === m.was_tech && x.tech !== m.was_tech)} stops are no longer yours.`); add(m.tech, `You have ${n((x) => x.tech === m.tech && x.was_tech !== m.tech)} more stops on ${nice(b.day as string)}.`); }
      }
      const { data: js } = await db.from("job_settings").select("notify_tech_assign").eq("company_id", current.id).maybeSingle();
      if (js?.notify_tech_assign !== false && lines.size) {
        const rows = Array.from(lines).map(([user_id, l]) => ({ company_id: current.id, user_id, job_id: null, kind: "route", title: "Your pool route changed", body: `${Array.from(l).join(" ")} Open My Jobs to see your day.` }));
        await db.from("job_notices").insert(rows);
        await Promise.all(rows.map((r) => pushToUsers(db, current.id, [r.user_id], { title: r.title, body: r.body, url: "/dashboard/jobs/mine", tag: `route-${r.user_id}` })));
      }
      // Al cliente solo si su día u hora cambió (que venga otro técnico no se avisa)
      const changed = moved.filter((m) => Date.parse(m.was) !== Date.parse(m.starts_at));
      if (b.notify === true && changed.length) {
        const [{ data: vs }, { data: jobs }] = await Promise.all([db.from("job_visits").select(VIS).in("id", changed.map((m) => m.visit_id)).eq("company_id", current.id), db.from("jobs").select(JOB).in("id", changed.map((m) => m.job_id)).eq("company_id", current.id)]);
        const jobOf = new Map(((jobs ?? []) as JobInfo[]).map((j) => [j.id, j])), list = (vs ?? []) as (VisitInfo & { job_id: string })[];
        const { data: me } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
        for (let i = 0; i < list.length; i += 5) {
          const r = await Promise.all(list.slice(i, i + 5).map(async (v) => { const job = jobOf.get(v.job_id); return job ? sendCustomerNotice(db, { kind: "rescheduled", job, visit: v, brand, origin, extra: { moved: b.reason === "rain" ? "rain" : "other" }, actor: { id: user.id, name: (me?.full_name as string) || "Office" } }).catch(() => null) : null; }));
          for (const x of r) { if (x?.ok) out.customers++; else if (x?.reason === "no_email" || x?.reason === "no_customer") out.noEmail++; else out.failed++; }
        }
      }
    } catch (e) { console.error("pool move notices", (e as Error)?.message); }
    return NextResponse.json(out);
  }

  if (b.action === "missed") {
    const id = ids([b.visitId], 1)[0];
    if (!id) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    if (!db) return NextResponse.json({ ok: false });
    if (!canManageJobs(current.role)) {
      const { data: mine } = await supabase.from("job_visit_techs").select("visit_id").eq("visit_id", id).eq("user_id", user.id).maybeSingle();
      if (!mine) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }
    // Se aparta primero: con dos toques sale un solo aviso
    const { data: m } = await db.from("pool_misses").update({ notified_at: new Date().toISOString() }).eq("visit_id", id).eq("company_id", current.id).is("notified_at", null).select("job_id, reason, note, back, new_visit_id, created_at, by_name").maybeSingle();
    if (!m) return NextResponse.json({ ok: true, already: true });
    const [{ data: job }, { data: nv }, { data: office }, brand] = await Promise.all([
      db.from("jobs").select(JOB).eq("id", m.job_id).maybeSingle(),
      m.new_visit_id ? db.from("job_visits").select(VIS).eq("id", m.new_visit_id).maybeSingle() : Promise.resolve({ data: null }),
      db.from("company_members").select("user_id").eq("company_id", current.id).in("role", ["owner", "manager", "office"]).eq("is_active", true),
      brandOf(db, current.id),
    ]);
    if (!job) return NextResponse.json({ ok: false });
    const j = job as JobInfo, visit = nv as VisitInfo | null;
    const why = ({ gate: "Gate locked", dog: "Dog loose", weather: "Rain or lightning", refused: "Not allowed in" } as Record<string, string>)[m.reason as string] ?? "Other";
    const title = `⚠️ ${((m.by_name as string) || "Your technician").split(" ")[0]} couldn't service ${j.customer_name || j.number}`;
    const body = [`${why}${m.note ? `: ${m.note}` : ""}`, visit?.starts_at ? `Back ${new Date(visit.starts_at).toLocaleString("en-US", { timeZone: brand.timezone, weekday: "short", hour: "numeric", minute: "2-digit" })}` : "Needs a new date", j.number].join(" · ");
    const to = (office ?? []).map((o) => o.user_id as string).filter((x) => x !== user.id);
    if (to.length) {
      await db.from("job_notices").insert(to.map((user_id) => ({ company_id: current.id, user_id, job_id: j.id, kind: "on_hold", title, body })));
      await pushToUsers(db, current.id, to, { title, body, url: `/dashboard/jobs/${j.id}`, tag: `job-${j.id}` });
    }
    const customer = await sendCustomerNotice(db, { kind: "missed", job: j, visit, brand, origin, extra: { missed: { why: m.reason as string, at: m.created_at as string, back: m.back as "tomorrow" } }, actor: { id: user.id, name: (m.by_name as string) || "Technician" } }).catch(() => null);
    return NextResponse.json({ ok: true, customer: customer ? { ok: customer.ok, reason: customer.reason } : null });
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}

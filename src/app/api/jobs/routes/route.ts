import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { geocodeLine, census, isUS, nominatim, type Hit } from "@/lib/geocode-server";
import { JobInfo, admin, brandOf, pushToUsers } from "@/lib/jobs-notify";
import { sendCustomerNotice } from "@/lib/customer-notices";
import { appOrigin } from "@/lib/team";
import {
  FixedStop, Place, Plan, PlanStop, Pt, RoutePoints, Shop, SkippedStop, basicMatrix, bestOrder, fmtDrive, fmtMiles, resolvePoints, roundUp5,
} from "@/lib/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// =====================================================================
// Paso 11.3 · Rutas optimizadas
//  GET                       → puntos de inicio/fin de cada persona, taller y si hay llave de OpenRouteService
//  POST { action: "plan" }   → calcula el mejor orden y las horas nuevas (no cambia nada)
//  POST { action: "apply" }  → mueve las visitas, guarda la ruta y avisa al colaborador (y al cliente si se pide)
//  POST { action: "points" } → guarda de dónde sale / a dónde regresa una persona
//  POST { action: "shop" }   → guarda la dirección del taller / oficina
// Solo dueño, manager y oficina (la base de datos lo vuelve a revisar).
// =====================================================================
const MIN = 60000;
const UUID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const orsKey = () => process.env.ORS_API_KEY?.trim() || "";

type VisitRow = {
  id: string; job_id: string; starts_at: string; ends_at: string; arrival_window_min: number | null; status: string; customer_reply: string | null;
  job_visit_techs: { user_id: string; is_lead: boolean }[];
  jobs: { number: string; title: string | null; customer_name: string; customer_id: string | null; address_id: string | null; site_address: JobInfo["site_address"]; cancelled_at: string | null } | null;
};
type AddrRow = { id: string; street: string | null; city: string | null; state: string | null; zip: string | null; country: string | null; lat: number | null; lng: number | null; geo_status: string | null };

const line = (a: JobInfo["site_address"]) => (a ? [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && String(x).trim()).join(", ") : "");

// ---------- OpenRouteService (opcional, llave gratis) ----------
async function orsPost(path: string, body: unknown, ms = 12000): Promise<unknown | undefined> {
  const key = orsKey();
  if (!key) return undefined;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`https://api.openrouteservice.org${path}`, {
      method: "POST", headers: { Authorization: key, "Content-Type": "application/json", Accept: "application/json, application/geo+json" },
      body: JSON.stringify(body), signal: ctl.signal, cache: "no-store",
    });
    return r.ok ? await r.json() : undefined;
  } catch { return undefined; } finally { clearTimeout(t); }
}
async function matrixFor(pts: Pt[]): Promise<{ miles: number[][]; mins: number[][]; engine: "basic" | "ors" }> {
  if (pts.length > 1 && pts.length <= 50) {
    const j = await orsPost("/v2/matrix/driving-car", { locations: pts.map((p) => [p.lng, p.lat]), metrics: ["distance", "duration"], units: "mi" }) as
      { distances?: (number | null)[][]; durations?: (number | null)[][] } | undefined;
    if (j?.distances && j?.durations && j.distances.every((r) => r.every((x) => x !== null))) {
      return { miles: j.distances as number[][], mins: (j.durations as number[][]).map((r) => r.map((s) => s / 60)), engine: "ors" };
    }
  }
  return { ...basicMatrix(pts), engine: "basic" };
}
async function roadLine(pts: Pt[]): Promise<{ line: [number, number][]; miles: number; mins: number } | null> {
  if (pts.length < 2 || pts.length > 50) return null;
  const j = await orsPost("/v2/directions/driving-car/geojson", { coordinates: pts.map((p) => [p.lng, p.lat]) }) as
    { features?: { geometry?: { coordinates?: [number, number][] }; properties?: { summary?: { distance?: number; duration?: number } } }[] } | undefined;
  const f = j?.features?.[0];
  if (!f?.geometry?.coordinates?.length) return null;
  return { line: f.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]), miles: (f.properties?.summary?.distance ?? 0) / 1609.344, mins: (f.properties?.summary?.duration ?? 0) / 60 };
}

// Ruta de una persona en un día
async function planFor(o: {
  userId: string; day: string; visits: VisitRow[]; coords: Map<string, Pt>; points: RoutePoints | null; shop: Shop; now: number;
}): Promise<Plan | null> {
  const mine = o.visits.filter((v) => v.job_visit_techs.some((t) => t.user_id === o.userId));
  if (!mine.length) return null;
  const leadOf = (v: VisitRow) => (v.job_visit_techs.find((t) => t.is_lead) ?? v.job_visit_techs[0])?.user_id;
  const skipped: SkippedStop[] = [];
  const fixed: (FixedStop & { pt: Pt | null })[] = [];
  const movable: { v: VisitRow; pt: Pt }[] = [];
  for (const v of mine) {
    const name = v.jobs?.customer_name || v.jobs?.number || "";
    const pt = v.jobs?.address_id ? o.coords.get(v.jobs.address_id) ?? null : null;
    if (v.status !== "scheduled") { fixed.push({ visit_id: v.id, customer_name: name, status: v.status, start: v.starts_at, end: v.ends_at, lat: pt?.lat ?? null, lng: pt?.lng ?? null, pt }); continue; }
    if (leadOf(v) !== o.userId) { skipped.push({ visit_id: v.id, job_id: v.job_id, customer_name: name, why: "other_lead", lead_name: leadOf(v) }); continue; }
    if (!pt) { skipped.push({ visit_id: v.id, job_id: v.job_id, customer_name: name, why: "no_coords" }); continue; }
    movable.push({ v, pt });
  }
  const { start, end, noStart } = resolvePoints(o.points, o.shop, { home: "Home", shop: "Shop", other: "Other" });
  const base: Plan = {
    key: `${o.userId}|${o.day}`, user_id: o.userId, day: o.day, start, end, stops: [], skipped,
    fixed: fixed.map(({ pt: _pt, ...f }) => f), before: { miles: 0, min: 0 }, after: { miles: 0, min: 0 }, geometry: [], engine: "basic", changed: false, noStart,
  };
  if (!movable.length) return base;

  // Punto y hora de arranque: lo último que ya está en camino / hecho (con dirección), si no, su punto de inicio
  fixed.sort((a, b) => a.end.localeCompare(b.end));
  const lastFixed = [...fixed].reverse().find((f) => f.pt);
  const anchor: Pt | null = lastFixed?.pt ?? start;
  const byOld = [...movable].sort((a, b) => a.v.starts_at.localeCompare(b.v.starts_at));
  const firstOld = new Date(byOld[0].v.starts_at).getTime();

  // Matriz: [anchor?] + paradas + [regreso?]
  const pts: Pt[] = [];
  const aIdx = anchor ? pts.push(anchor) - 1 : null;
  const sIdx = movable.map((m) => pts.push(m.pt) - 1);
  const eIdx = end ? pts.push(end) - 1 : null;
  const m = await matrixFor(pts);
  const order = bestOrder(m.mins, sIdx, aIdx, eIdx).map((i) => movable[sIdx.indexOf(i)]);

  const sum = (list: { pt: Pt }[]) => {
    let mi = 0, mn = 0, prev = aIdx;
    for (const x of list) { const i = sIdx[movable.indexOf(x as typeof movable[number])]; if (prev !== null) { mi += m.miles[prev][i]; mn += m.mins[prev][i]; } prev = i; }
    if (eIdx !== null && prev !== null) { mi += m.miles[prev][eIdx]; mn += m.mins[prev][eIdx]; }
    return { miles: Math.round(mi * 10) / 10, min: Math.round(mn) };
  };

  // Horas nuevas: la primera parada conserva la hora con la que empezaba el día; las demás van una tras otra con el manejo en medio
  let prevEnd: number | null = lastFixed ? Math.max(new Date(lastFixed.end).getTime(), o.now) : null;
  let prevIdx = aIdx;
  const stops: PlanStop[] = order.map((x, k) => {
    const i = sIdx[movable.indexOf(x)];
    const drive = prevIdx !== null ? m.mins[prevIdx][i] : 0;
    const miles = prevIdx !== null ? m.miles[prevIdx][i] : 0;
    const dur = Math.max(15, Math.round((new Date(x.v.ends_at).getTime() - new Date(x.v.starts_at).getTime()) / MIN));
    let s = k === 0 ? Math.max(firstOld, prevEnd !== null ? roundUp5(prevEnd + drive * MIN) : firstOld) : roundUp5((prevEnd as number) + drive * MIN);
    if (k === 0 && prevEnd === null) s = firstOld;
    prevEnd = s + dur * MIN; prevIdx = i;
    return {
      visit_id: x.v.id, job_id: x.v.job_id, number: x.v.jobs?.number ?? "", customer_name: x.v.jobs?.customer_name || x.v.jobs?.number || "", title: x.v.jobs?.title ?? null,
      address: line(x.v.jobs?.site_address ?? null), lat: x.pt.lat, lng: x.pt.lng, dur_min: dur, window_min: x.v.arrival_window_min ?? 0,
      old_start: new Date(x.v.starts_at).toISOString(), old_end: new Date(x.v.ends_at).toISOString(), new_start: new Date(s).toISOString(), new_end: new Date(prevEnd).toISOString(),
      drive_min: Math.round(drive), miles: Math.round(miles * 10) / 10, confirmed: x.v.customer_reply === "confirmed",
      techs: x.v.job_visit_techs.map((t) => t.user_id),
    };
  });
  const before = sum(byOld), after = sum(order);
  const changed = stops.some((s) => new Date(s.new_start).getTime() !== new Date(s.old_start).getTime());

  // Línea del mapa: por las calles con ORS; si no, en línea recta
  const path: Pt[] = [...(anchor ? [anchor] : []), ...order.map((x) => x.pt), ...(end ? [end] : [])];
  const road = m.engine === "ors" ? await roadLine(path) : null;
  return {
    ...base, stops, before, after: road ? { miles: Math.round(road.miles * 10) / 10, min: Math.round(road.mins) } : after,
    geometry: road?.line ?? path.map((p) => [p.lat, p.lng] as [number, number]), engine: m.engine, changed,
  };
}

// Coordenadas de las direcciones de esos trabajos (las que falten se buscan ahora, gratis, y quedan guardadas)
async function coordsFor(sb: Awaited<ReturnType<typeof getSession>>["supabase"], ids: string[], started: number) {
  const out = new Map<string, Pt>();
  if (!ids.length) return out;
  const { data } = await sb.from("customer_addresses").select("id, street, city, state, zip, country, lat, lng, geo_status").in("id", ids);
  for (const a of (data ?? []) as AddrRow[]) {
    if (a.lat !== null && a.lng !== null) { out.set(a.id, { lat: Number(a.lat), lng: Number(a.lng) }); continue; }
    if (a.geo_status || !a.street || !(a.city || a.zip) || Date.now() - started > 30000) continue;
    const q = [a.street, a.city, [a.state, a.zip].filter(Boolean).join(" "), isUS(a.country) ? "" : a.country].filter((x) => x && String(x).trim()).join(", ");
    const first: Hit = isUS(a.country) ? await census(q) : null;
    const hit: Hit = first && first !== "fail" ? first : await nominatim(isUS(a.country) ? `${q}, USA` : q);
    if (hit === "fail") continue;
    await sb.rpc("address_geo_set", { p_id: a.id, p_lat: hit?.lat ?? null, p_lng: hit?.lng ?? null, p_status: hit ? "ok" : "not_found" });
    if (hit) out.set(a.id, hit);
  }
  return out;
}

export async function GET() {
  const { supabase, current } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const [pts, s] = await Promise.all([
    supabase.from("member_route_points").select("*").eq("company_id", current.id),
    supabase.from("job_settings").select("route_shop_address, route_shop_lat, route_shop_lng, notify_customer").eq("company_id", current.id).maybeSingle(),
  ]);
  if (pts.error) return NextResponse.json({ needsSql: true, points: [], shop: null, ors: Boolean(orsKey()) });
  const st = s.data as { route_shop_address: string | null; route_shop_lat: number | null; route_shop_lng: number | null; notify_customer: string } | null;
  // Si todavía no hay taller, se propone la dirección de la compañía
  let suggest: string | null = null;
  if (!st?.route_shop_address) { const { data: c } = await supabase.from("companies").select("address").eq("id", current.id).maybeSingle(); suggest = (c?.address as string | null) ?? null; }
  return NextResponse.json({
    points: pts.data ?? [], ors: Boolean(orsKey()), notifyCustomer: st?.notify_customer ?? "ask",
    shop: { address: st?.route_shop_address ?? null, lat: st?.route_shop_lat ?? null, lng: st?.route_shop_lng ?? null, suggest },
  });
}

export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const started = Date.now();

  // ---------- Taller / oficina ----------
  if (b.action === "shop") {
    const address = typeof b.address === "string" ? b.address.trim().slice(0, 300) : "";
    let hit: Hit = null;
    if (address) { hit = await geocodeLine(address); if (hit === "fail") return NextResponse.json({ error: "geo_fail" }, { status: 200 }); if (!hit) return NextResponse.json({ error: "not_found" }, { status: 200 }); }
    const { error } = await supabase.rpc("route_shop_save", { p_company: current.id, p_address: address || null, p_lat: hit?.lat ?? null, p_lng: hit?.lng ?? null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, shop: { address: address || null, lat: hit?.lat ?? null, lng: hit?.lng ?? null } });
  }

  // ---------- Puntos de una persona ----------
  if (b.action === "points") {
    const p = b.points as Partial<RoutePoints> | undefined;
    if (!p || typeof p.user_id !== "string" || !UUID.test(p.user_id)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const sk = ["home", "shop", "other", "first_job"].includes(p.start_kind as string) ? p.start_kind! : "shop";
    const ek = ["same", "home", "shop", "other", "last_job"].includes(p.end_kind as string) ? p.end_kind! : "same";
    const clean = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, 300) : "");
    const home = clean(p.home_address), sAddr = clean(p.start_address), eAddr = clean(p.end_address);
    // Solo se busca lo que cambió (lo demás conserva sus coordenadas)
    const { data: prev } = await supabase.from("member_route_points").select("*").eq("company_id", current.id).eq("user_id", p.user_id).maybeSingle();
    const old = prev as RoutePoints | null;
    const find = async (addr: string, oldAddr: string | null | undefined, oldLat: number | null | undefined, oldLng: number | null | undefined, field: string) => {
      if (!addr) return { lat: null, lng: null };
      if (old && addr === (oldAddr ?? "") && oldLat != null && oldLng != null) return { lat: oldLat, lng: oldLng };
      const hit = await geocodeLine(addr);
      if (hit === "fail") throw new Error(`geo_fail:${field}`);
      if (!hit) throw new Error(`not_found:${field}`);
      return hit;
    };
    try {
      const h = await find(home, old?.home_address, old?.home_lat, old?.home_lng, "home");
      const s = sk === "other" ? await find(sAddr, old?.start_address, old?.start_lat, old?.start_lng, "start") : { lat: null, lng: null };
      const e = ek === "other" ? await find(eAddr, old?.end_address, old?.end_lat, old?.end_lng, "end") : { lat: null, lng: null };
      if ((sk === "home" || ek === "home") && h.lat === null) return NextResponse.json({ error: "need_home" });
      if (sk === "other" && s.lat === null) return NextResponse.json({ error: "need_start" });
      if (ek === "other" && e.lat === null) return NextResponse.json({ error: "need_end" });
      const row = {
        user_id: p.user_id, start_kind: sk, start_address: sk === "other" ? sAddr : null, start_lat: s.lat, start_lng: s.lng,
        end_kind: ek, end_address: ek === "other" ? eAddr : null, end_lat: e.lat, end_lng: e.lng, home_address: home || null, home_lat: h.lat, home_lng: h.lng,
      };
      const { error } = await supabase.rpc("route_points_save", {
        p_company: current.id, p_user: row.user_id, p_start_kind: row.start_kind, p_start_address: row.start_address, p_start_lat: row.start_lat, p_start_lng: row.start_lng,
        p_end_kind: row.end_kind, p_end_address: row.end_address, p_end_lat: row.end_lat, p_end_lng: row.end_lng,
        p_home_address: row.home_address, p_home_lat: row.home_lat, p_home_lng: row.home_lng,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, points: row });
    } catch (err) { return NextResponse.json({ error: (err as Error).message }); }
  }

  // ---------- Calcular ----------
  if (b.action === "plan") {
    const ranges = (Array.isArray(b.ranges) ? b.ranges : []).filter((r): r is { day: string; from: string; to: string } =>
      Boolean(r) && DAY.test((r as { day: string }).day) && !Number.isNaN(Date.parse((r as { from: string }).from)) && !Number.isNaN(Date.parse((r as { to: string }).to))).slice(0, 7);
    const users = (Array.isArray(b.users) ? b.users : []).filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 60);
    if (!ranges.length || !users.length) return NextResponse.json({ plans: [] });
    const from = ranges.map((r) => r.from).sort()[0], to = ranges.map((r) => r.to).sort().reverse()[0];
    const [vq, pq, sq] = await Promise.all([
      supabase.from("job_visits").select("id, job_id, starts_at, ends_at, arrival_window_min, status, customer_reply, job_visit_techs ( user_id, is_lead ), jobs ( number, title, customer_name, customer_id, address_id, site_address, cancelled_at )")
        .eq("company_id", current.id).gte("starts_at", from).lt("starts_at", to).not("status", "in", "(cancelled,unscheduled)").order("starts_at"),
      supabase.from("member_route_points").select("*").eq("company_id", current.id).in("user_id", users),
      supabase.from("job_settings").select("route_shop_address, route_shop_lat, route_shop_lng").eq("company_id", current.id).maybeSingle(),
    ]);
    if (vq.error) return NextResponse.json({ error: vq.error.message }, { status: 400 });
    if (pq.error) return NextResponse.json({ needsSql: true, plans: [] });
    const visits = ((vq.data ?? []) as unknown as VisitRow[]).filter((v) => v.jobs && !v.jobs.cancelled_at && v.starts_at && v.ends_at);
    const coords = await coordsFor(supabase, Array.from(new Set(visits.map((v) => v.jobs?.address_id).filter((x): x is string => Boolean(x)))), started);
    const st = sq.data as { route_shop_address: string | null; route_shop_lat: number | null; route_shop_lng: number | null } | null;
    const shop: Shop = { address: st?.route_shop_address ?? null, lat: st?.route_shop_lat ?? null, lng: st?.route_shop_lng ?? null };
    const pointsOf = new Map(((pq.data ?? []) as RoutePoints[]).map((p) => [p.user_id, p]));
    const plans: Plan[] = [];
    for (const r of ranges) {
      const a = Date.parse(r.from), z = Date.parse(r.to);
      const dayVisits = visits.filter((v) => { const t = Date.parse(v.starts_at); return t >= a && t < z; });
      for (const u of users) {
        if (Date.now() - started > 50000) break;
        const p = await planFor({ userId: u, day: r.day, visits: dayVisits, coords, points: pointsOf.get(u) ?? null, shop, now: Date.now() });
        if (p) plans.push(p);
      }
    }
    return NextResponse.json({ plans, ors: Boolean(orsKey()) });
  }

  // ---------- Aplicar ----------
  if (b.action === "apply") {
    type In = { user_id: string; day: string; stops: { visit_id: string; old_start: string; new_start: string; new_end: string; techs?: string[] }[];
      after: { miles: number; min: number }; before: { miles: number; min: number }; geometry: [number, number][]; start: Place | null; end: Place | null; engine: string };
    const list = (Array.isArray(b.plans) ? b.plans : []).slice(0, 60) as In[];
    const notifyCustomers = b.notifyCustomers === true;
    const db = admin();
    const result = { moved: 0, saved: 0, failed: [] as string[], techs: 0, customers: 0, noEmail: 0 };
    const movedVisits: string[] = [];
    const touched = new Map<string, Set<string>>(); // persona → días
    for (const p of list) {
      if (typeof p?.user_id !== "string" || !UUID.test(p.user_id) || !DAY.test(p.day ?? "") || !Array.isArray(p.stops)) continue;
      let ok = true;
      for (const s of p.stops) {
        if (!UUID.test(s.visit_id) || Number.isNaN(Date.parse(s.new_start)) || Number.isNaN(Date.parse(s.new_end))) { ok = false; continue; }
        if (Date.parse(s.new_start) === Date.parse(s.old_start)) continue;
        const { error } = await supabase.rpc("visit_schedule", { p_visit: s.visit_id, p_starts: s.new_start, p_ends: s.new_end, p_window: null, p_techs: null, p_lead: null });
        if (error) { ok = false; result.failed.push(s.visit_id); continue; }
        result.moved++; movedVisits.push(s.visit_id);
        (s.techs ?? []).filter((t) => UUID.test(t)).forEach((t) => { if (!touched.has(t)) touched.set(t, new Set()); touched.get(t)!.add(p.day); });
      }
      const geom = Array.isArray(p.geometry) ? p.geometry.slice(0, 5000).filter((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite)) : [];
      const sv = await supabase.rpc("route_save", {
        p_company: current.id, p_user: p.user_id, p_day: p.day, p_visits: p.stops.map((s) => s.visit_id).filter((x) => UUID.test(x)),
        p_miles: Number(p.after?.miles) || 0, p_drive: Math.round(Number(p.after?.min) || 0), p_miles_before: Number(p.before?.miles) || null, p_drive_before: Math.round(Number(p.before?.min) || 0) || null,
        p_geometry: geom, p_start: p.start ?? null, p_end: p.end ?? null, p_engine: p.engine === "ors" ? "ors" : "basic",
      });
      if (!sv.error) result.saved++;
      if (ok && p.stops.length) { if (!touched.has(p.user_id)) touched.set(p.user_id, new Set()); touched.get(p.user_id)!.add(p.day); }
    }

    if (db && touched.size) {
      // Un solo aviso por persona y día: "Tu ruta cambió" (campana + push al celular)
      const { data: s } = await db.from("job_settings").select("notify_tech_assign").eq("company_id", current.id).maybeSingle();
      const byKey = new Map(list.map((p) => [`${p.user_id}|${p.day}`, p]));
      const rows: { company_id: string; user_id: string; job_id: null; kind: string; title: string; body: string }[] = [];
      touched.forEach((days, uid) => days.forEach((day) => {
        const p = byKey.get(`${uid}|${day}`);
        const d = new Date(`${day}T12:00:00`);
        const when = d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" });
        const title = `Your route for ${when} changed`;
        const body = p ? `${p.stops.length} stop${p.stops.length === 1 ? "" : "s"} · ${fmtMiles(Number(p.after?.miles) || 0)} · ${fmtDrive(Number(p.after?.min) || 0)} driving. Open My Jobs to see the new order and times.`
          : "The time of one of your jobs changed. Open My Jobs to see your day.";
        rows.push({ company_id: current.id, user_id: uid, job_id: null, kind: "route", title, body });
      }));
      if (s?.notify_tech_assign !== false && rows.length) {
        await db.from("job_notices").insert(rows);
        for (const r of rows) result.techs += await pushToUsers(db, current.id, [r.user_id], { title: r.title, body: r.body, url: "/dashboard/jobs/mine", tag: `route-${r.user_id}` });
      }
    }

    // Clientes cuya hora cambió: el mismo correo "Su cita tiene nueva fecha" (con botón Cambiar fecha)
    if (db && notifyCustomers && movedVisits.length) {
      const brand = await brandOf(db, current.id);
      const origin = appOrigin(request.headers.get("origin") || `https://${request.headers.get("host")}`);
      const { data: vs } = await db.from("job_visits").select("id, visit_no, starts_at, ends_at, arrival_window_min, job_id").in("id", movedVisits);
      const jobIds = Array.from(new Set((vs ?? []).map((v) => v.job_id as string)));
      const { data: js } = await db.from("jobs").select("id, company_id, number, title, customer_id, customer_name, customer_phone, site_address").in("id", jobIds).eq("company_id", current.id);
      const jobOf = new Map(((js ?? []) as JobInfo[]).map((j) => [j.id, j]));
      for (const v of (vs ?? []) as { id: string; visit_no: number; starts_at: string; ends_at: string; arrival_window_min: number; job_id: string }[]) {
        const job = jobOf.get(v.job_id);
        if (!job?.customer_id) continue;
        const r = await sendCustomerNotice(db, { kind: "rescheduled", job, visit: v, brand, origin, actor: { id: user.id, name: "Route optimizer" } });
        if (r.ok) result.customers++; else if (r.reason === "no_email") result.noEmail++;
      }
    }
    return NextResponse.json({ ok: true, ...result });
  }

  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}

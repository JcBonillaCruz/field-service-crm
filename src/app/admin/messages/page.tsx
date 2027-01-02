import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage, showsTestCompanies } from "@/lib/admin-guard";
import { AdminCompany, accessOfRow, ago, idleDays } from "@/lib/admin-data";
import { PageTitle } from "@/components/admin/ui";
import Link from "next/link";
import MessageForm, { type Draft } from "@/components/admin/MessageForm";
import { KIND_STYLE } from "@/lib/notice-kinds";
import EndNotice from "@/components/admin/EndNotice";
import AdminIcon from "@/components/admin/AdminIcon";

type N = { id: string; batch_id: string | null; company_id: string | null; title: string; body: string; kind: string | null; placement: string | null; via_app: boolean; via_email: boolean; emailed: number; expires_at: string | null; created_at: string };

// Paso 6.27 · Messages: redactar a la izquierda (con vista previa) y lo enviado abajo, agrupado por envío
export default async function AdminMessages({ searchParams }: { searchParams: { tab?: string; from?: string } }) {
  const { db, env } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data: rows }, { data: hist }, { data: ds }] = await Promise.all([
    db.rpc("admin_companies"),
    db.from("platform_notices").select("id, batch_id, company_id, title, body, kind, placement, via_app, via_email, emailed, expires_at, created_at").order("created_at", { ascending: false }).limit(300),
    db.from("platform_notice_dismissals").select("notice_id"),
  ]);
  // Paso 10.4b: en la beta también cuentan las empresas de prueba (para ver cómo se ven los anuncios)
  const beta = showsTestCompanies(env);
  const every = (rows ?? []) as AdminCompany[];
  const all = beta ? every : every.filter((c) => !c.is_demo);
  const acc = all.map((c) => ({ c, a: accessOfRow(c) }));
  const counts: Record<string, number> = {
    all: all.length,
    trial: acc.filter((x) => x.c.plan === "trial" || x.c.plan === "beta").length,
    paying: acc.filter((x) => ["monthly", "quarterly", "semiannual", "annual"].includes(x.c.plan || "")).length,
    lifetime: acc.filter((x) => x.c.plan === "courtesy").length,
    quiet: acc.filter((x) => idleDays(x.c) >= 7).length,
  };
  const name = new Map(((rows ?? []) as AdminCompany[]).map((c) => [c.id, c.name]));
  const seen = new Map<string, number>();
  ((ds ?? []) as { notice_id: string }[]).forEach((d) => seen.set(d.notice_id, (seen.get(d.notice_id) ?? 0) + 1));

  // Un envío a varias empresas = una sola fila en el historial
  const groups = new Map<string, { n: N; ids: string[]; emailed: number; closed: number }>();
  ((hist ?? []) as N[]).forEach((n) => {
    const k = n.batch_id ?? n.id;
    const g = groups.get(k) ?? { n, ids: [], emailed: 0, closed: 0 };
    g.ids.push(n.company_id ?? ""); g.emailed += n.emailed || 0; g.closed += seen.get(n.id) ?? 0;
    groups.set(k, g);
  });
  const sent = Array.from(groups.entries()).slice(0, 40);
  const m = await getTranslations("adminMsg");
  const onSent = searchParams.tab === "sent";
  // "Usar otra vez": abre uno ya enviado para mandarlo de nuevo con cambios
  const from = searchParams.from && /^[0-9a-f-]{36}$/i.test(searchParams.from) ? searchParams.from : null;
  const { data: old } = from ? await db.from("platform_notices").select("kind, title, body, placement, countdown, cta_label, cta_url, video_url, bg_color, text_color, accent_color, icon, image_url, repeat_daily, via_app, via_email").eq("id", from).maybeSingle() : { data: null };
  const tab = (on: boolean) => `rounded-lg px-4 py-2 text-[13.5px] font-semibold transition-colors ${on ? "bg-white text-[#0b1f3a] shadow-[0_1px_2px_rgba(11,31,58,0.1)]" : "text-[#5b6675] hover:text-[#0b1f3a]"}`;
  const nowIso = new Date().toISOString();

  return (
    <>
      <PageTitle title={t("nav.messages")} sub={t("x.messagesSub")} />
      <nav className="mb-5 inline-flex gap-1 rounded-[11px] bg-[#e6e9ed] p-1">
        <Link href="/admin/messages" aria-current={!onSent ? "page" : undefined} className={tab(!onSent)}>{m("tabNew")}</Link>
        <Link href="/admin/messages?tab=sent" aria-current={onSent ? "page" : undefined} className={tab(onSent)}>{m("tabSent")} ({groups.size})</Link>
      </nav>
      {!onSent && <MessageForm key={from ?? "new"} companies={every.map((c) => ({ id: c.id, name: c.name, demo: Boolean(c.is_demo) }))} counts={counts} initial={old as Draft | null} />}
      {onSent && <section className="overflow-hidden rounded-[14px] border border-[#e6e9ed] bg-white">
        <h2 className="border-b border-[#eef1f4] px-5 py-3.5 text-[15px] font-bold">{t("sentMessages")}</h2>
        {sent.length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-[#5b6675]">{t("noMessages")}</p> : (
          <ul className="divide-y divide-[#f1f3f5]">
            {sent.map(([k, g]) => {
              const kind = (g.n.kind || "notice") as keyof typeof KIND_STYLE;
              const st = KIND_STYLE[kind] ?? KIND_STYLE.notice;
              const active = g.n.via_app && (!g.n.expires_at || g.n.expires_at > nowIso);
              const target = g.ids.length > 1 ? t("x.nCompanies", { n: g.ids.length }) : name.get(g.ids[0]) ?? t("allCompanies");
              return (
                <li key={k} className="flex flex-wrap items-center gap-3 px-5 py-4 text-[13px] transition-colors hover:bg-[#f7faf9]">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: st.tint, color: st.ink }}><AdminIcon name={st.icon} size={17} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold">{g.n.title}</p>
                    <p className="truncate text-[13px] text-[#334155]">{g.n.body}</p>
                    <p className="text-[12px] text-[#5b6675]">
                      {t(`x.kind.${kind}`)} · {target}
                      {g.n.via_app ? ` · ${t(`x.place.${g.n.placement || "top"}`)}` : ""}
                      {g.n.via_email ? ` · ${t("emails", { n: g.emailed })}` : ""}
                      {g.n.via_app ? ` · ${t("closedBy", { n: g.closed })}` : ""}
                    </p>
                  </div>
                  {g.n.via_app && (active
                    ? <span className="rounded-full bg-[#e2f3ef] px-2.5 py-1 text-[11.5px] font-bold text-[#0f766e]">{g.n.expires_at ? t("x.showingUntil", { d: new Date(g.n.expires_at).toLocaleDateString(locale, { month: "short", day: "numeric" }) }) : t("x.showing")}</span>
                    : <span className="rounded-full bg-[#f1f3f5] px-2.5 py-1 text-[11.5px] font-bold text-[#5b6675]">{t("x.ended")}</span>)}
                  {active && <EndNotice id={k} />}
                  <Link href={`/admin/messages?from=${g.n.id}`} prefetch={false} className="whitespace-nowrap rounded-lg border border-[#e1e5ea] px-3 py-1.5 text-[12.5px] font-semibold hover:bg-[#f6f7f9]">{m("again")}</Link>
                  <span className="whitespace-nowrap text-[12px] text-[#6b7583]">{ago(g.n.created_at, locale)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>}
    </>
  );
}

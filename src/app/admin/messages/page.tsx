import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { AdminCompany, ago } from "@/lib/admin-data";
import { Card, PageTitle } from "@/components/admin/ui";
import MessageForm from "@/components/admin/MessageForm";
import AdminIcon from "@/components/admin/AdminIcon";

type N = { id: string; company_id: string | null; title: string; via_app: boolean; via_email: boolean; emailed: number; created_at: string };

export default async function AdminMessages() {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data: rows }, { data: hist }, { data: ds }] = await Promise.all([
    db.rpc("admin_companies"),
    db.from("platform_notices").select("id, company_id, title, via_app, via_email, emailed, created_at").order("created_at", { ascending: false }).limit(60),
    db.from("platform_notice_dismissals").select("notice_id"),
  ]);
  const cos = ((rows ?? []) as AdminCompany[]).filter((c) => !c.is_demo).map((c) => ({ id: c.id, name: c.name }));
  const name = new Map(((rows ?? []) as AdminCompany[]).map((c) => [c.id, c.name]));
  const seen = new Map<string, number>();
  ((ds ?? []) as { notice_id: string }[]).forEach((d) => seen.set(d.notice_id, (seen.get(d.notice_id) ?? 0) + 1));

  return (
    <>
      <PageTitle title={t("nav.messages")} sub={t("messagesSub")} />
      <div className="grid gap-5 xl:grid-cols-[1fr_1.1fr]">
        <Card title={t("newMessage")} icon="send"><div className="p-5"><MessageForm companies={cos} /></div></Card>
        <Card title={t("sentMessages")} icon="clock">
          {((hist ?? []) as N[]).length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-slate-500">{t("noMessages")}</p> : (
            <ul className="divide-y divide-slate-100">
              {((hist ?? []) as N[]).map((n) => (
                <li key={n.id} className="flex items-start gap-3 px-5 py-3 text-[14px]">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><AdminIcon name={n.via_email && !n.via_app ? "mail" : "bell"} size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{n.title}</p>
                    <p className="text-[12.5px] text-slate-500">{n.company_id ? name.get(n.company_id) ?? "—" : t("allCompanies")}{n.via_email ? ` · ${t("emails", { n: n.emailed })}` : ""}{n.via_app ? ` · ${t("closedBy", { n: seen.get(n.id) ?? 0 })}` : ""}</p>
                  </div>
                  <span className="whitespace-nowrap text-[12.5px] text-slate-400">{ago(n.created_at, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

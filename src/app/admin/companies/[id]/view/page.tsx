import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { Card } from "@/components/admin/ui";
import AdminIcon from "@/components/admin/AdminIcon";
import { usd0 } from "@/lib/billing";

// Paso 6.26 · "Ver su cuenta": solo lectura. El superusuario mira, no cambia nada.
export default async function AdminViewAccount({ params }: { params: { id: string } }) {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data: co }, { data: customers }, { data: jobs }, { data: docs }] = await Promise.all([
    db.from("companies").select("id, name, industry, phone, email").eq("id", params.id).maybeSingle(),
    db.from("customers").select("id, display_name, phone, email, created_at").eq("company_id", params.id).eq("is_archived", false).order("created_at", { ascending: false }).limit(50),
    db.from("jobs").select("id, number, title, customer_name, status, scheduled_at, estimated_total").eq("company_id", params.id).order("created_at", { ascending: false }).limit(30),
    db.from("sales_docs").select("id, kind, number, customer_name, status, total, amount_paid, doc_date").eq("company_id", params.id).in("kind", ["invoice", "quote"]).order("created_at", { ascending: false }).limit(30),
  ]);
  if (!co) notFound();
  const c = co as { id: string; name: string };
  const dt = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" }) : "—";
  const th = "px-5 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400";
  const td = "px-5 py-2.5";

  return (
    <>
      <Link href={`/admin/companies/${c.id}`} className="inline-flex items-center gap-1.5 text-[14px] font-medium text-slate-500 hover:text-[#0f766e]"><AdminIcon name="back" size={16} />{c.name}</Link>
      <div className="mt-3 mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-[1.6rem] font-semibold tracking-tight">{t("viewTitle", { name: c.name })}</h1>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[12.5px] font-semibold text-slate-600"><AdminIcon name="eye" size={14} />{t("readOnly")}</span>
      </div>
      <div className="space-y-5">
        <Card title={t("vJobs")} icon="briefcase">
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[14px]">
            <thead><tr className="border-b border-slate-100"><th className={th}>#</th><th className={th}>{t("vTitle")}</th><th className={th}>{t("vCustomer")}</th><th className={th}>{t("col.status")}</th><th className={th}>{t("vDate")}</th></tr></thead>
            <tbody>{((jobs ?? []) as { id: string; number: string | null; title: string | null; customer_name: string | null; status: string; scheduled_at: string | null }[]).map((j) => (
              <tr key={j.id} className="border-b border-slate-50"><td className={`${td} tabular-nums text-slate-500`}>{j.number}</td><td className={td}>{j.title || "—"}</td><td className={td}>{j.customer_name || "—"}</td><td className={td}><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-medium">{j.status}</span></td><td className={`${td} text-slate-500`}>{dt(j.scheduled_at)}</td></tr>
            ))}</tbody></table></div>
          {(jobs ?? []).length === 0 && <p className="px-5 pb-5 text-[14px] text-slate-500">{t("vNone")}</p>}
        </Card>
        <Card title={t("vDocs")} icon="receipt">
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[14px]">
            <thead><tr className="border-b border-slate-100"><th className={th}>#</th><th className={th}>{t("vCustomer")}</th><th className={th}>{t("col.status")}</th><th className={th}>{t("vTotal")}</th><th className={th}>{t("vDate")}</th></tr></thead>
            <tbody>{((docs ?? []) as { id: string; kind: string; number: string; customer_name: string | null; status: string; total: number; doc_date: string | null }[]).map((d) => (
              <tr key={d.id} className="border-b border-slate-50"><td className={`${td} tabular-nums`}><span className="mr-1.5 text-[11px] uppercase text-slate-400">{d.kind === "quote" ? "Q" : "INV"}</span>{d.number}</td><td className={td}>{d.customer_name || "—"}</td><td className={td}><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-medium">{d.status}</span></td><td className={`${td} tabular-nums`}>{usd0(Number(d.total || 0))}</td><td className={`${td} text-slate-500`}>{dt(d.doc_date)}</td></tr>
            ))}</tbody></table></div>
          {(docs ?? []).length === 0 && <p className="px-5 pb-5 text-[14px] text-slate-500">{t("vNone")}</p>}
        </Card>
        <Card title={t("vCustomers")} icon="users">
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[14px]">
            <thead><tr className="border-b border-slate-100"><th className={th}>{t("vName")}</th><th className={th}>{t("vPhone")}</th><th className={th}>Email</th><th className={th}>{t("vDate")}</th></tr></thead>
            <tbody>{((customers ?? []) as { id: string; display_name: string | null; phone: string | null; email: string | null; created_at: string }[]).map((x) => (
              <tr key={x.id} className="border-b border-slate-50"><td className={td}>{x.display_name || "—"}</td><td className={`${td} text-slate-500`}>{x.phone || "—"}</td><td className={`${td} text-slate-500`}>{x.email || "—"}</td><td className={`${td} text-slate-500`}>{dt(x.created_at)}</td></tr>
            ))}</tbody></table></div>
          {(customers ?? []).length === 0 && <p className="px-5 pb-5 text-[14px] text-slate-500">{t("vNone")}</p>}
        </Card>
      </div>
    </>
  );
}

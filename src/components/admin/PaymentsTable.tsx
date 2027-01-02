"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { lastDay, usd0 } from "@/lib/billing";
import RefundButton from "@/components/admin/RefundButton";
import AdminIcon from "@/components/admin/AdminIcon";

type P = { id: string; company_id: string; amount: number; refunded: number; plan: string; method: string | null; note: string | null; paid_on: string; period_to: string | null };
const METHODS = ["all", "Card", "Zelle", "Cel", "Cash", "Check"];

// Paso 6.27 · Historial de pagos con filtro por forma de pago
export default function PaymentsTable({ pays, names, locale }: { pays: P[]; names: Record<string, string>; locale: string }) {
  const t = useTranslations("admin");
  const tr = useTranslations("adminRefund");
  const [m, setM] = useState("all");
  const list = pays.filter((p) => m === "all" || p.method === m || (m === "Card" && Boolean(p.method?.startsWith("Card"))));
  const dt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" });
  const th = "px-4 py-3 text-[11.5px] font-bold uppercase tracking-[0.04em] text-[#5b6675]";
  return (
    <section className="mt-4 overflow-hidden rounded-[14px] border border-[#e6e9ed] bg-white">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#eef1f4] px-5 py-3.5">
        <h2 className="mr-3 text-[15px] font-bold">{t("x.history")}</h2>
        {METHODS.map((k) => (
          <button key={k} type="button" onClick={() => setM(k)}
            className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${m === k ? "border-[#c7e6de] bg-[#e2f3ef] text-[#0f766e]" : "border-[#e1e5ea] bg-white text-[#334155] hover:border-[#cfd6dd]"}`}>
            {k === "all" ? t("filter.all") : t(`m.${k}`)}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[13px]">
          <thead><tr><th className={th}>{t("vDate")}</th><th className={th}>{t("col.company")}</th><th className={th}>{t("pPlan")}</th><th className={th}>{t("method")}</th><th className={th}>{t("pCovers")}</th><th className={th}>{t("note")}</th><th className={`${th} text-right`}>{t("amount")}</th><th className={th}><span className="sr-only">{tr("button")}</span></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className="border-t border-[#f0f2f4] hover:bg-[#f4f9f8]">
                <td className="px-4 py-3 text-[#5b6675]">{dt(p.paid_on)}</td>
                <td className="px-4 py-3"><Link href={`/admin/companies?open=${p.company_id}`} prefetch={false} className="font-semibold hover:text-[#0f766e]">{names[p.company_id] ?? "—"}</Link></td>
                <td className="px-4 py-3">{t(`plan.${p.plan}`)}</td>
                <td className="px-4 py-3">{p.method ? <span className="rounded-full bg-[#f1f3f5] px-2.5 py-1 text-[12px] font-semibold">{p.method.startsWith("Card") ? t("m.Card") : t.has(`m.${p.method}`) ? t(`m.${p.method}`) : p.method}</span> : "—"}</td>
                <td className="px-4 py-3 text-[#5b6675]">{p.period_to ? `${t("until")} ${lastDay(p.period_to, locale)}` : "—"}</td>
                <td className="max-w-[220px] truncate px-4 py-3 text-[#5b6675]">{p.note || ""}</td>
                <td className="px-4 py-3 text-right font-bold tabular-nums text-[#0f766e]">{usd0(p.amount)}{Number(p.refunded) > 0 && <span className="block text-[11.5px] font-semibold text-[#c03434]">{tr("back", { a: usd0(p.refunded) })}</span>}</td>
                <td className="px-4 py-3 text-right">{Number(p.refunded) < Number(p.amount) && <RefundButton id={p.id} company={names[p.company_id] ?? "—"} />}</td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td colSpan={8} className="px-5 py-12 text-center">
                <div className="mx-auto flex max-w-sm flex-col items-center gap-2.5">
                  <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#e2f3ef] text-[#0f766e]"><AdminIcon name="cash" size={24} /></span>
                  <b className="text-[14px]">{t("x.noPayYet")}</b>
                  <span className="text-[12.5px] leading-relaxed text-[#5b6675]">{t("x.noPayHint")}</span>
                </div>
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import SelectMenu from "@/components/ui/SelectMenu";
import { btnPrimary } from "@/components/admin/ui";
import { ALERTS_EVENT, markSeen } from "@/components/admin/AdminBell";
import { AdminSupportItem, STATUS_TONE, statusList } from "@/lib/support";

// Los estados de tickets e ideas, en tres grupos para el filtro
const GROUP: Record<string, string> = { open: "open", answered: "answered", planned: "answered", closed: "closed", done: "closed", declined: "closed" };

// Paso N.3 · Bandeja de tickets e ideas: se abre uno, se lee, se contesta y se le cambia el estado
export default function SupportDesk({ items, openId }: { items: AdminSupportItem[]; openId: string | null }) {
  const t = useTranslations("adminSupport");
  const s = useTranslations("help.status");
  const locale = useLocale();
  const router = useRouter();
  const [kind, setKind] = useState<"all" | "ticket" | "idea">("all");
  const [st, setSt] = useState("all");
  const [open, setOpen] = useState<string | null>(openId);
  const [q, setQ] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<"" | "ok" | "nomail" | "err">("");
  const [mounted, setMounted] = useState(false); // la hora se escribe ya en el navegador (el servidor está en UTC)
  useEffect(() => setMounted(true), []);
  useEffect(() => { setReply(""); setNote(""); if (open) markSeen(open); }, [open]);
  useEffect(() => { if (openId) setOpen(openId); }, [openId]); // al tocar otro aviso estando ya en esta pantalla
  const pending = (k: string) => items.filter((x) => (k === "all" || x.kind === k) && x.status === "open").length;
  const find = q.trim().replace(/^#/, "").toLowerCase(); // buscar por número, empresa, correo o texto: en todos, no solo los pendientes
  const list = find
    ? items.filter((x) => [String(x.number), x.company, x.name, x.email, x.message].some((v) => (v ?? "").toLowerCase().includes(find)))
    : items.filter((x) => x.id === open || ((kind === "all" || x.kind === kind) && (st === "all" || GROUP[x.status] === st)))
      .sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.updated_at.localeCompare(a.updated_at)); // lo pendiente, primero
  const when = (x: string) => !mounted ? "" : new Date(x).toLocaleString(locale === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  async function save(id: string, body: { reply?: string; status?: string }) {
    setBusy(true); setNote("");
    const r = await fetch("/api/admin/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    setBusy(false);
    setNote(!j ? "err" : body.reply && !j.mailed ? "nomail" : "ok");
    if (j) { setReply(""); router.refresh(); window.dispatchEvent(new Event(ALERTS_EVENT)); }
  }
  const tab = (on: boolean) => `rounded-lg px-3.5 py-2 text-[13px] font-semibold transition-colors ${on ? "bg-white text-[#0b1f3a] shadow-[0_1px_2px_rgba(11,31,58,0.1)]" : "text-[#5b6675] hover:text-[#0b1f3a]"}`;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-[11px] bg-[#e6e9ed] p-1" role="group" aria-label={t("title")}>
          {(["all", "ticket", "idea"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setOpen(null); }} className={tab(kind === k)}>
              {t(k === "all" ? "all" : k === "ticket" ? "tickets" : "ideas")}{pending(k) > 0 && <span className="ml-1.5 rounded-full bg-[#e8713a] px-1.5 py-0.5 text-[11px] font-bold text-white">{pending(k)}</span>}
            </button>
          ))}
        </div>
        <div className="w-full sm:w-56"><SelectMenu ariaLabel={t("status")} value={st} onChange={setSt} options={["all", "open", "answered", "closed"].map((k) => ({ value: k, label: t(`st.${k}`) }))} /></div>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("find")} aria-label={t("find")} className="h-10 w-full rounded-[10px] border border-[#e1e5ea] bg-white px-3.5 text-[13.5px] outline-none focus:border-[#0f766e] sm:w-80" />
      </div>
      {!list.length ? <p className="rounded-[14px] border border-[#e6e9ed] bg-white px-5 py-10 text-center text-[14px] text-[#5b6675]">{t("empty")}</p> : (
        <ul className="space-y-2.5">
          {list.map((x) => (
            <li key={x.id} className="rounded-[14px] border border-[#e6e9ed] bg-white">
              <button type="button" onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3.5 text-left sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-bold text-[#0b1f3a]"><span className="mr-2 tabular-nums text-[#5b6675]">{s(`${x.kind}.name`)} #{x.number}</span>{x.company ?? x.name ?? x.email}</span>
                  <span className="block truncate text-[13px] text-[#5b6675]">{x.message}</span>
                </span>
                <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_TONE[x.status] ?? ""}`}>{s(`${x.kind}.${x.status}`)}</span>
                <span className="whitespace-nowrap text-[12px] text-[#6b7583]">{when(x.updated_at)}</span>
              </button>
              {open === x.id && (
                <div className="border-t border-[#eef1f4] px-4 py-4 sm:px-5">
                  <p className="text-[12.5px] leading-relaxed text-[#5b6675]">
                    <b className="text-[#334155]">{t.has(`topic.${x.topic}`) ? t(`topic.${x.topic}`) : x.topic}</b>{x.name ? ` · ${x.name}` : ""} · <a href={`mailto:${x.email}`} className="text-[#0f766e] hover:underline">{x.email}</a>
                    {x.phone && <> · <a href={`tel:${x.phone}`} className="text-[#0f766e] hover:underline">{x.phone}</a></>}
                    {x.page && <> · {t("page")}: {x.page}</>}
                    {x.company_id && <> · <Link prefetch={false} href={`/admin/companies/${x.company_id}`} className="font-semibold text-[#0f766e] hover:underline">{t("seeCompany")}</Link></>}
                  </p>
                  <div className="mt-3 space-y-2.5">
                    {[{ id: "0", from_admin: false, author_name: x.name, body: x.message, created_at: x.created_at }, ...x.messages].map((m) => (
                      <div key={m.id} className={`max-w-[44rem] rounded-xl px-3.5 py-2.5 ${m.from_admin ? "ml-auto bg-[#e2f3ef]" : "bg-[#f4f6f8]"}`}>
                        <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#0b1f3a]">{m.body}</p>
                        <p className="mt-1 text-[11.5px] text-[#6b7583]">{m.from_admin ? "BrightPro" : m.author_name || x.email} · {when(m.created_at)}</p>
                      </div>
                    ))}
                  </div>
                  <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} aria-label={t("reply")} placeholder={t("replyPh")} className="mt-4 w-full rounded-xl border border-[#dfe4e9] px-3.5 py-2.5 text-[14px]" />
                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <button type="button" disabled={busy || reply.trim().length < 2} onClick={() => save(x.id, { reply })} className={btnPrimary}>{busy ? t("sending") : t("send")}</button>
                    <div className="w-52"><SelectMenu ariaLabel={t("status")} value={x.status} onChange={(v) => v !== x.status && save(x.id, { status: v })} options={statusList(x.kind).map((k) => ({ value: k, label: s(`${x.kind}.${k}`) }))} /></div>
                    {note && <span role="status" className={`text-[13px] font-semibold ${note === "err" ? "text-[#c03434]" : "text-[#0f766e]"}`}>{t(`n.${note}`)}</span>}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

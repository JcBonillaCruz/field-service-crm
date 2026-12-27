"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTeamBase } from "@/components/team/useTeamBase";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { toCsv } from "@/lib/csv";
import { Role } from "@/lib/types";
import Avatar from "@/components/Avatar";
import SelectMenu from "@/components/ui/SelectMenu";
import { Toast } from "@/components/sales/SalesBits";
import { ActiveArt, InviteArt, MembersArt, TechArt } from "@/components/team/TeamArt";
import { Invite, Member, PRESENCE_DOT, ROLE_INFO, inviteLink } from "@/lib/team";
import RowActions from "@/components/ui/RowActions";
import { WorkerType, defaultReceives } from "@/lib/operations";
import { useTranslations } from "next-intl";
import { useTeamTx } from "@/i18n/useTeamTx";

// Tipo de trabajador y si recibe trabajos (Paso 5.3)
export type WorkInfo = { worker_type: WorkerType; can_receive_jobs: boolean | null };

type Tab = "members" | "invites";

// Team: quién trabaja en la compañía, con qué rol, y las invitaciones pendientes
export default function TeamView({ companyId, members, invites, vanOf, me, myRole, needsSql, initialTab, work = {} }: {
  companyId: string; members: Member[]; invites: Invite[]; vanOf: Record<string, string>; me: string; myRole: Role; needsSql: boolean; initialTab: Tab;
  work?: Record<string, WorkInfo>;
}) {
  const t = useTranslations("teamView");
  const tx = useTeamTx();
  const { presence: presenceOf, date: fmtDate } = tx;
  const teamError = tx.err;
  const router = useRouter();
  const base = useTeamBase();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [toast, setToast] = useState("");
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2400); };
  // Presencia en vivo: se actualiza cada 2 minutos y solo si la pestaña está a la vista
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const iv = setInterval(() => { if (document.visibilityState !== "visible") return; setNow(Date.now()); router.refresh(); }, 120000); return () => clearInterval(iv); }, [router]);
  // Un clic en cualquier parte de la fila abre a esa persona (menos sobre el teléfono, el lápiz, la papelera o el menú ⋯)
  const openRow = (e: React.MouseEvent | React.KeyboardEvent, m: Member) => {
    if ((e.target as HTMLElement).closest("a, button, input, [role='menu'], [role='menuitem'], [role='dialog']")) return;
    if ("key" in e) { if (e.key !== "Enter" || e.target !== e.currentTarget) return; }
    router.push(`${base}/${m.user_id}/edit`);
  };
  const onlineCount = members.filter((m) => m.is_active && presenceOf(m, now).tone === "on").length;
  const kpi = {
    total: members.length, active: members.filter((m) => m.is_active).length,
    techs: members.filter((m) => m.role === "technician" && m.is_active).length, pending: invites.length,
  };
  const shown = useMemo(() => members.filter((m) => (role === "all" || m.role === role)
    && `${m.full_name} ${m.email} ${m.job_title ?? ""} ${m.phone ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())), [members, q, role]);
  const shownInv = useMemo(() => invites.filter((i) => (role === "all" || i.role === role)
    && `${i.full_name ?? ""} ${i.email}`.toLowerCase().includes(q.trim().toLowerCase())), [invites, q, role]);
  const canTouch = (m: Member) => m.user_id !== me && !(myRole === "manager" && (m.role === "owner" || m.role === "manager"));

  async function toggle(m: Member) {
    const { error } = await createClient().rpc("team_update_member", { p_company: companyId, p_user: m.user_id, p_role: m.role, p_active: !m.is_active, p_job_title: m.job_title ?? "", p_phone: m.phone ?? "" });
    if (error) return say(teamError(error));
    say(m.is_active ? t("deactivated", { name: m.full_name }) : t("reactivated", { name: m.full_name })); router.refresh();
  }
  async function removeMember(m: Member) {
    if (!(await confirmDelete({ title: t("removeQ", { name: m.full_name }), message: t("removeMsg") }))) return;
    const res = await fetch("/api/team/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: m.user_id }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return say(data.error || t("eRemove"));
    say(data.loginDeleted ? t("removedLogin", { name: m.full_name }) : t("removed", { name: m.full_name })); router.refresh();
  }
  async function resend(i: Invite) {
    const res = await fetch("/api/team/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resend: i.id }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    say(!res?.ok ? data.error || t("eResend") : data.emailed ? t("emailed", { email: i.email }) : data.emailNote || t("renewed"));
    router.refresh();
  }
  async function revoke(i: Invite) {
    if (!(await confirmDelete({ title: t("revokeQ", { name: i.full_name || i.email }), message: t("revokeMsg") }))) return;
    const { error } = await createClient().from("company_invites").update({ revoked_at: new Date().toISOString() }).eq("id", i.id);
    if (error) return say(teamError(error));
    say(t("revoked")); router.refresh();
  }
  function exportCsv() {
    const rows = [["Name", "Email", "Role", "Job title", "Phone", "Van", "Status", "Joined"],
      ...members.map((m) => [m.full_name, m.email, ROLE_INFO[m.role].label, m.job_title ?? "", m.phone ?? "", vanOf[m.user_id] ?? "", m.is_active ? "Active" : "Inactive", m.joined_at ?? ""])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" }));
    a.download = `team-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  return (
    <div className="px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-2xl">{t("title")}</h1>
          <p className="mt-0.5 text-[13.5px] text-slate-500 lg:text-sm">{t("subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={exportCsv} className="hidden h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-[14px] font-medium text-slate-600 transition-colors hover:border-[#14a39a] hover:text-[#0f766e] sm:inline-flex">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></svg> {t("export")}
          </button>
          <Link prefetch={false} href={`${base}/invite`} className="group/n inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0b1f3a] px-4 text-[15px] font-semibold text-white shadow-sm shadow-[#0b1f3a]/30 transition-colors hover:bg-[#152b4d]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover/n:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("add")}
          </Link>
        </div>
      </div>

      {needsSql && <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t.rich("needsSql", { b: (c) => <b>{c}</b> })}</p>}

      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label={t("kTotal")} value={kpi.total} Art={MembersArt} hint={t("kTotalHint")} onClick={() => { setTab("members"); setRole("all"); }} />
        <Kpi label={t("kOnline")} value={onlineCount} Art={ActiveArt} hint={t("kOnlineHint", { a: kpi.active, b: kpi.total - kpi.active })} />
        <Kpi label={t("kTechs")} value={kpi.techs} Art={TechArt} hint={t("kTechsHint")} onClick={() => { setTab("members"); setRole("technician"); }} />
        <Kpi label={t("kPending")} value={kpi.pending} Art={InviteArt} hint={kpi.pending ? t("kPendingHint") : t("kPendingNone")} onClick={() => setTab("invites")} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <div className="flex rounded-xl bg-slate-100 p-1">
          {([["members", t("tabMembers", { n: members.length })], ["invites", t("tabInvites", { n: invites.length })]] as [Tab, string][]).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={`rounded-lg px-3.5 py-2 text-[14px] font-medium transition-colors ${tab === k ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPh")} aria-label={t("search")}
          className="h-11 min-w-0 flex-1 basis-56 rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />
        <div className="w-full sm:w-48">
          <SelectMenu ariaLabel={t("role")} value={role} onChange={setRole} options={[{ value: "all", label: t("allRoles") }, ...(["owner", "manager", "office", "technician"] as Role[]).map((r) => ({ value: r, label: tx.role(r).label }))]} />
        </div>
      </div>

      {tab === "members" ? (
        shown.length === 0 ? <Empty text={members.length ? t("noMatch") : t("first")} /> : (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[900px] text-left text-[14px]">
                <thead><tr className="border-b border-slate-200 bg-[#fafbfc] text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">{t("cMember")}</th><th className="px-3 py-3">{t("role")}</th><th className="px-3 py-3">{t("cJob")}</th><th className="px-3 py-3">{t("cPhone")}</th>
                  <th className="px-3 py-3">{t("cVan")}</th><th className="px-3 py-3">{t("cConn")}</th><th className="px-3 py-3">{t("cStatus")}</th><th className="w-36 px-4 py-3" />
                </tr></thead>
                <tbody>
                  {shown.map((m) => (
                    <tr key={m.user_id} tabIndex={0} title={t("open", { name: m.full_name })} onClick={(e) => openRow(e, m)} onKeyDown={(e) => openRow(e, m)}
                      className="group cursor-pointer border-b border-slate-100 transition-colors last:border-0 hover:bg-[#f6fbfa] focus-visible:bg-[#f6fbfa] focus-visible:outline-none">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="relative shrink-0"><Avatar name={m.full_name} url={m.avatar_url} seed={m.user_id} size={38} />
                            <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${PRESENCE_DOT[presenceOf(m, now).tone]}`} /></span>
                          <div className="min-w-0"><p className="truncate font-semibold text-[#0b1f3a]">{m.full_name}{m.user_id === me && <span className="ml-1.5 text-[12px] font-normal text-slate-400">{t("you")}</span>}</p><p className="truncate text-[12.5px] text-slate-500">{m.email}</p></div>
                        </div>
                      </td>
                      <td className="px-3 py-3"><div className="flex flex-col items-start gap-1"><RolePill r={m.role} /><WorkTag m={m} w={work[m.user_id]} /></div></td>
                      <td className="px-3 py-3 text-slate-600">{m.job_title || <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-3 text-slate-600">{m.phone ? <a href={`tel:${m.phone}`} className="hover:text-[#0f766e]">{m.phone}</a> : <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-3 text-slate-600">{vanOf[m.user_id] || <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-3"><PresenceTag m={m} now={now} /></td>
                      <td className="px-3 py-3"><StatusPill on={m.is_active} /></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canTouch(m) && <RowActions label={m.full_name} editHref={`${base}/${m.user_id}/edit`} onDelete={() => removeMember(m)} />}
                          <RowMenu m={m} canTouch={canTouch(m)} onToggle={() => toggle(m)} onRemove={() => removeMember(m)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 lg:hidden">
              {shown.map((m) => (
                <li key={m.user_id} onClick={(e) => openRow(e, m)} className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-[#f6fbfa]">
                  <span className="relative shrink-0"><Avatar name={m.full_name} url={m.avatar_url} seed={m.user_id} size={44} />
                    <span className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-white ${PRESENCE_DOT[presenceOf(m, now).tone]}`} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15.5px] font-semibold text-[#0b1f3a]">{m.full_name}</p>
                    <p className="truncate text-[12.5px] text-slate-500">{[m.job_title, vanOf[m.user_id], m.phone].filter(Boolean).join(" · ") || m.email}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5"><RolePill r={m.role} /><WorkTag m={m} w={work[m.user_id]} />{!m.is_active && <StatusPill on={false} />}<PresenceTag m={m} now={now} small /></div>
                  </div>
                  <RowMenu m={m} canTouch={canTouch(m)} onToggle={() => toggle(m)} onRemove={() => removeMember(m)} />
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        shownInv.length === 0 ? <Empty text={invites.length ? t("noInvMatch") : t("noInv")} /> : (
          <ul className="mt-4 space-y-3">
            {shownInv.map((i) => {
              const expired = new Date(i.expires_at).getTime() < Date.now();
              return (
                <li key={i.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={i.full_name || i.email} url={null} seed={i.email} size={40} />
                      <div className="min-w-0"><p className="truncate font-semibold text-[#0b1f3a]">{i.full_name || i.email}</p><p className="truncate text-[12.5px] text-slate-500">{i.email}</p></div>
                    </div>
                    <div className="flex items-center gap-2"><RolePill r={i.role} />
                      <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${expired ? "bg-[#fff1f2] text-[#be123c] ring-[#fecdd3]" : "bg-[#fff7e6] text-[#b45309] ring-[#fcdca4]"}`}>{expired ? t("expired") : t("pending")}</span>
                    </div>
                  </div>
                  <p className="mt-2 text-[12.5px] text-slate-500">{i.invited_by_name ? t("invitedBy", { d: fmtDate(i.created_at), by: i.invited_by_name }) : t("invited", { d: fmtDate(i.created_at) })} · {expired ? t("expiredOn", { d: fmtDate(i.expires_at) }) : t("expiresOn", { d: fmtDate(i.expires_at) })}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => { navigator.clipboard?.writeText(inviteLink(window.location.origin, i.token)); say(t("linkCopied")); }} className="rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-700 hover:border-[#14a39a] hover:text-[#0f766e]">{t("copyLink")}</button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(t("joinUs", { link: typeof window !== "undefined" ? inviteLink(window.location.origin, i.token) : "" }))}`} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-700 hover:border-[#14a39a] hover:text-[#0f766e]">WhatsApp</a>
                    <button type="button" onClick={() => resend(i)} className="rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-700 hover:border-[#14a39a] hover:text-[#0f766e]">{expired ? t("renew") : t("resend")}</button>
                    <button type="button" onClick={() => revoke(i)} className="ml-auto rounded-lg px-3 py-2 text-[13.5px] font-medium text-red-600 hover:bg-red-50">{t("cancel")}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      <Link prefetch={false} href={`${base}/invite`} aria-label={t("invite")}
        className="fixed bottom-6 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#0b1f3a] text-white shadow-lg shadow-[#0b1f3a]/30 active:scale-95 lg:hidden">
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
      </Link>
      <Toast text={toast} />
    </div>
  );
}

function Kpi({ label, value, Art, hint, onClick }: { label: string; value: number; Art: (p: { size?: number }) => JSX.Element; hint: string; onClick?: () => void }) {
  const cls = `group block w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_rgba(15,40,60,0.09)] lg:p-4 ${onClick ? "cursor-pointer" : "cursor-default"}`;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><p className="truncate text-[12.5px] font-medium text-slate-500 lg:text-[13px]">{label}</p>
          <p className="mt-1 text-[22px] font-semibold tabular-nums tracking-tight text-[#0b1f3a] lg:text-[21px]">{value}</p></div>
        <span className="shrink-0"><Art size={34} /></span>
      </div>
      <p className="mt-0.5 truncate text-[12.5px] text-slate-500">{hint}</p>
    </>
  );
  return onClick ? <button type="button" onClick={onClick} className={cls}>{body}</button> : <div className={cls}>{body}</div>;
}

function RolePill({ r }: { r: Role }) {
  const tx = useTeamTx();
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${ROLE_INFO[r].tone}`}>{tx.role(r).label}</span>;
}
function StatusPill({ on }: { on: boolean }) {
  const t = useTranslations("teamView");
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${on ? "bg-[#e7f6f1] text-[#0f766e] ring-[#bfe6da]" : "bg-[#fff1f2] text-[#be123c] ring-[#fecdd3]"}`}>{on ? t("active") : t("inactive")}</span>;
}
function Empty({ text }: { text: string }) {
  const t = useTranslations("teamView");
  const base = useTeamBase();
  return (
    <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <MembersArt size={64} />
      <p className="mt-3 text-[15px] font-medium text-slate-600">{text}</p>
      <Link prefetch={false} href={`${base}/invite`} className="mt-4 rounded-lg bg-[#0b1f3a] px-4 py-2.5 text-[15px] font-semibold text-white hover:bg-[#152b4d]">{t("plusAdd")}</Link>
    </div>
  );
}

function RowMenu({ m, canTouch, onToggle, onRemove }: { m: Member; canTouch: boolean; onToggle: () => void; onRemove: () => void }) {
  const t = useTranslations("teamView");
  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[14px] text-slate-700 data-[focus]:bg-slate-50";
  const base = useTeamBase();
  return (
    <Menu>
      <MenuButton aria-label={t("actionsFor", { name: m.full_name })} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-[#14a39a] hover:text-[#0f766e]">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><circle cx="10" cy="4.5" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="10" cy="15.5" r="1.6" /></svg>
      </MenuButton>
      <MenuItems anchor="bottom end" transition className="z-[100] mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-xl transition duration-100 data-[closed]:opacity-0">
        <MenuItem><Link prefetch={false} href={`${base}/${m.user_id}/edit`} className={item}>{t("editRole")}</Link></MenuItem>
        {m.phone && <MenuItem><a href={`tel:${m.phone}`} className={item}>{t("call")}</a></MenuItem>}
        <MenuItem><a href={`mailto:${m.email}`} className={item}>{t("email")}</a></MenuItem>
        {canTouch && <MenuItem><button type="button" onClick={onToggle} className={`${item} ${m.is_active ? "text-amber-700" : "text-[#0f766e]"}`}>{m.is_active ? t("deactivate") : t("activate")}</button></MenuItem>}
        {canTouch && <MenuItem><button type="button" onClick={onRemove} className={`${item} text-red-600`}>{t("remove")}</button></MenuItem>}
      </MenuItems>
    </Menu>
  );
}

function PresenceTag({ m, now, small }: { m: Member; now: number; small?: boolean }) {
  const p = useTeamTx().presence(m, now);
  const tone = p.tone === "on" ? "text-[#15803d]" : p.tone === "idle" ? "text-[#b45309]" : "text-[#be123c]";
  return (
    <span title={p.detail} className={`inline-flex items-center gap-1.5 whitespace-nowrap ${small ? "text-[12px]" : "text-[13px]"} font-medium ${tone}`}>
      <span className={`h-2 w-2 rounded-full ${PRESENCE_DOT[p.tone]} ${p.tone === "on" ? "shadow-[0_0_0_3px_rgba(34,197,94,0.2)]" : ""}`} />{p.label}
    </span>
  );
}

// "Employee · Gets jobs" / "Subcontractor" — chiquito debajo del rol
function WorkTag({ m, w }: { m: Member; w?: WorkInfo }) {
  const t = useTranslations("teamView");
  const type = w?.worker_type ?? "employee";
  const gets = w?.can_receive_jobs ?? defaultReceives(m.role);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-medium text-slate-500">
      <span className={`rounded-full px-2 py-0.5 ring-1 ${type === "subcontractor" ? "bg-[#fff7ed] text-[#c2410c] ring-[#fed7aa]" : "bg-slate-50 text-slate-600 ring-slate-200"}`}>{t(`w.${type}`)}</span>
      {gets && (
        <span title={t("canJobs")} className="inline-flex items-center gap-1 text-[#0f766e]">
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h12v10H4zM4 9h12M7.5 3.5v3M12.5 3.5v3" /></svg>{t("jobs")}
        </span>
      )}
    </span>
  );
}

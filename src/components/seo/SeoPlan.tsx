"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import SelectMenu from "@/components/ui/SelectMenu";
import { Toast } from "@/components/sales/SalesBits";
import { KINDS, SeoBoard, SeoKind, SeoMember, SeoStatus, SeoTask, fmtDate, shiftMonth } from "@/lib/seo";
import { Icon, PAGE, sPri, sSec, useSeoFmt } from "@/components/seo/SeoBits";
import PlanBoard, { PlanCalendar } from "@/components/seo/PlanBoard";
import TaskWindow, { ClientName, TaskPreset } from "@/components/seo/TaskWindow";
import { useMoveTask } from "@/components/seo/useTasks";

// Paso M.5a · Plan del mes: las tareas de todos los clientes, en tablero o en calendario
export default function SeoPlan({ companyId, first, clients, team, start }: { companyId: string; first: SeoBoard; clients: ClientName[]; team: SeoMember[]; start: { client: string; status?: SeoStatus; kind: SeoKind | "all"; fresh: boolean } }) {
  const [b, setB] = useState(first);
  const [client, setClient] = useState(start.client);
  const [kind, setKind] = useState<SeoKind | "all">(start.kind);
  const [who, setWho] = useState("all");
  const [cal, setCal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ task: SeoTask | null; preset?: TaskPreset } | null>(start.fresh ? { task: null } : null);
  const [toast, setToast] = useState("");
  const f = useSeoFmt(b.today), t = f.t;
  const move = useMoveTask(setToast, f.near);
  const turn = useRef(0);
  useEffect(() => { setB(first); turn.current++; }, [first]);
  useEffect(() => { if (toast) { const x = setTimeout(() => setToast(""), 2800); return () => clearTimeout(x); } }, [toast]);
  const load = useCallback(async (month: string) => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_board", { p_company: companyId, p_month: month });
    if (me !== turn.current) return;
    if (error || !data) setToast(t("loadFail")); else setB(data as SeoBoard);
    setBusy(false);
  }, [companyId, t]);
  useLive(["seo_tasks", "seo_clients"], () => load(b.month));
  const go = (n: number) => { setBusy(true); load(shiftMonth(b.month, n)); };
  async function onMove(x: SeoTask, s: SeoStatus) {
    const put = (y: SeoTask) => setB((o) => ({ ...o, tasks: o.tasks.map((z) => (z.id === y.id ? y : z)) }));
    put({ ...x, status: s }); // se ve al instante; si falla, regresa
    put((await move(x, s)) ?? x);
  }
  const mine = useMemo(() => b.tasks.filter((x) => (client === "all" || x.client_id === client) && (who === "all" || (x.assignee ?? "") === who)), [b, client, who]);
  const tasks = useMemo(() => (kind === "all" ? mine : mine.filter((x) => x.kind === kind)), [mine, kind]);
  const name = f.month(b.month), future = b.month > b.today.slice(0, 10);
  const arrow = "flex h-10 w-10 items-center justify-center rounded-[11px] border border-[#cfd8dd] bg-white transition-colors hover:border-[#0b1f3a] disabled:opacity-50";
  return (
    <div className={PAGE}>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-2.5">
          <button type="button" disabled={busy} onClick={() => go(-1)} aria-label={t("prevMonth")} className={arrow}><Icon n="left" /></button>
          <div className="min-w-0"><h1 className="text-[20px] font-bold tracking-tight">{t("planOf", { month: name })}{b.month.slice(0, 4) !== b.today.slice(0, 4) ? ` ${fmtDate(b.month, "en-US", { year: "numeric" })}` : ""}</h1></div>
          <button type="button" disabled={busy} onClick={() => go(1)} aria-label={t("nextMonth")} className={arrow}><Icon n="right" /></button>
        </div>
        <div className="flex gap-2.5 max-sm:w-full"><button type="button" onClick={() => setCal(!cal)} className={`${sSec} max-sm:flex-1`}><Icon n={cal ? "board" : "calendar"} />{t(cal ? "boardV" : "calV")}</button><button type="button" disabled={!clients.some((c) => c.active)} onClick={() => setOpen({ task: null, preset: { client_id: client === "all" ? undefined : client } })} className={`${sPri} max-sm:flex-1`}><Icon n="plus" />{t("newTask")}</button></div>
      </header>
      <div className="mb-3 flex flex-wrap gap-2.5">
        <div className="w-60 max-sm:min-w-0 max-sm:flex-1"><SelectMenu value={client} ariaLabel={t("client")} onChange={setClient} options={[{ value: "all", label: t("allClients") }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} /></div>
        {team.length > 1 && <div className="w-52 max-sm:min-w-0 max-sm:flex-1"><SelectMenu value={who} ariaLabel={t("who")} onChange={setWho} options={[{ value: "all", label: t("allTeam") }, ...team.map((m) => ({ value: m.user_id, label: m.full_name })), { value: "", label: t("nobody") }]} /></div>}
      </div>
      <div role="group" aria-label={t("area")} className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">{(["all", ...KINDS] as const).map((k) => { const on = kind === k; return <button key={k} type="button" aria-pressed={on} onClick={() => setKind(k)} className={`h-[38px] shrink-0 whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold transition-colors ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dde1] bg-white text-[#46566a] hover:border-[#0f766e] hover:text-[#0f766e]"}`}>{k === "all" ? t("allAreas") : t(`kind.${k}`)}</button>; })}</div>
      {future && <p className="mb-4 rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3 text-[13.5px] text-[#33445a]">{t("futureHint", { month: name })}</p>}
      <div className={busy ? "opacity-60 transition-opacity" : ""}>
        {cal ? <PlanCalendar tasks={tasks} today={b.today} month={b.month} showClient={client === "all"} onOpen={(task) => setOpen({ task })} />
          : <PlanBoard tasks={tasks} today={b.today} team={team} showClient={client === "all"} startAt={start.status} onOpen={(task) => setOpen({ task })} onMove={onMove}
              onAdd={(status) => setOpen({ task: null, preset: { status, client_id: client === "all" ? undefined : client, kind: kind === "all" ? undefined : kind, due: b.month.slice(0, 7) === b.today.slice(0, 7) ? undefined : b.month } })} />}
      </div>
      {open && <TaskWindow key={open.task?.id ?? "new"} companyId={companyId} task={open.task} preset={open.preset} clients={clients} team={team} today={b.today} onClose={() => setOpen(null)} onSaved={(m) => { setOpen(null); setToast(m); load(b.month); }} />}
      <Toast text={toast} />
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import SelectMenu from "@/components/ui/SelectMenu";
import { SeoClientFull, SeoClientRow, SeoClientState, SeoMember } from "@/lib/seo";
import { ClientTable, Icon, PAGE, clientHref, sCard, sInput, sPri, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import { DeleteWindow, EditWindow } from "@/components/seo/SeoClientEdit";
import { usePull } from "@/components/seo/ConnectBits";
import NewSeoClient from "@/components/seo/NewSeoClient";
import { MarketingArt } from "@/components/AppIcons";

type Data = { today: string; clients: SeoClientRow[] };
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STATES: SeoClientState[] = ["ok", "late", "waiting", "finished", "future", "paused", "ended"];

// Paso M.5a · Marketing → Clientes
export default function SeoClients({ companyId, first, team, boss, me, openNew }: { companyId: string; first: Data; team: SeoMember[]; boss: boolean; me: string; openNew: boolean }) {
  const router = useRouter();
  const [d, setD] = useState(first);
  const [q, setQ] = useState("");
  const [state, setState] = useState("all");
  const [adding, setAdding] = useState(openNew);
  const { t } = useSeoFmt(d.today);
  const turn = useRef(0);
  useEffect(() => { setD(first); turn.current++; }, [first]);
  useEffect(() => { if (openNew) setAdding(true); }, [openNew]);
  const reload = useCallback(async () => {
    const mine = ++turn.current, { data, error } = await createClient().rpc("seo_clients_page", { p_company: companyId });
    if (mine === turn.current && !error && data) setD(data as Data);
  }, [companyId]);
  useLive(["seo_tasks", "seo_clients", "seo_packages"], () => reload());
  // Lápiz y papelera de cada renglón: abren las mismas ventanas de la ficha, sin salir de la lista
  const [toast, say] = useSeoToast(), { pull } = usePull(say, reload), [win, setWin] = useState<{ k: "edit" | "delete"; d: SeoClientFull } | null>(null), asked = useRef("");
  const openWin = async (k: "edit" | "delete", id: string) => {
    const key = `${k}${id}`; if (asked.current === key) return; asked.current = key;
    const { data, error } = await createClient().rpc("seo_client_get", { p_id: id }); if (asked.current !== key) return; asked.current = "";
    if (error || !data) return say(t("loadFail")); setWin({ k, d: data as SeoClientFull });
  };
  const close = () => { setAdding(false); if (openNew) router.replace("/dashboard/marketing/clients"); };
  // "Todos" no muestra los que ya terminaron: esos se buscan con el filtro
  const rows = useMemo(() => d.clients.filter((c) => (state === "all" ? c.status !== "ended" : c.state === state) && (!q.trim() || fold(`${c.name} ${c.package ?? ""}`).includes(fold(q.trim())))), [d, q, state]);
  return (
    <div className={PAGE}>
      <header className="mb-4 flex items-center gap-3"><h1 className="min-w-0 flex-1 text-[20px] font-bold tracking-tight">{t("clients")}</h1><button type="button" onClick={() => setAdding(true)} className={sPri}><Icon n="plus" />{t("newClient")}</button></header>
      {!d.clients.length ? (
        <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><MarketingArt size={72} /><h2 className="mt-3 text-[17px] font-bold">{t("emptyT")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t("emptyS")}</p></section>
      ) : (<>
        <div className="mb-3 flex flex-wrap gap-2.5"><input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} placeholder={t("search")} className={`${sInput} min-w-0 flex-1 basis-52 sm:max-w-sm`} />
          <div className="w-52 max-sm:flex-1"><SelectMenu value={state} ariaLabel={t("stateCol")} onChange={setState} options={[{ value: "all", label: t("allStates") }, ...STATES.map((s) => ({ value: s, label: t(`state.${s}`) }))]} /></div></div>
        <section className={`${sCard} overflow-hidden`}>{rows.length ? <ClientTable rows={rows} today={d.today} onEdit={(id) => openWin("edit", id)} onDelete={boss ? (id) => openWin("delete", id) : undefined} /> : <p className="py-12 text-center text-[14px] text-[#55657a]">{t("noMatch")}</p>}</section>
      </>)}
      {win?.k === "edit" && <EditWindow d={win.d} boss={boss} onDelete={() => setWin({ ...win, k: "delete" })} onClose={() => setWin(null)} onSaved={async (linked) => { say(t(linked ? "cx.savedPull" : "saved")); await reload(); if (linked) pull(win.d.client.id); }} />}
      {win?.k === "delete" && <DeleteWindow d={win.d} onClose={() => setWin(null)} onGone={() => { say(t("deleted")); reload(); }} />}
      {toast}
      {adding && <NewSeoClient companyId={companyId} team={team} today={d.today} boss={boss} me={me} onClose={close} onDone={(id) => { router.push(clientHref(id)); router.refresh(); }} />}
    </div>
  );
}

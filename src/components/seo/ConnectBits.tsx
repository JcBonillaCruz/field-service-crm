"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import SearchSelect from "@/components/ui/SearchSelect";
import { ConnectData, Pick3, SRCS, Src } from "@/lib/seo-data";
import { sLabel, sLink, sSub } from "@/components/seo/SeoBits";
import { Win, useWin } from "@/components/seo/SeoWin";
import { KindArt } from "@/components/seo/portal/Progress";
import Link from "next/link";

// Paso M.5c · Piezas de Conexiones y Datos.
// El logo es el archivo oficial de cada empresa, sin redibujarlo (public/brands). Mientras no esté el archivo, va un dibujo propio de BrightPro.
const LOGO: Record<Src | "ub", string | null> = { gsc: null, ga4: null, ub: null, lf: "/brands/local-falcon.png" };
export const ToolLogo = ({ s, size = 44 }: { s: Src | "ub"; size?: number }) => (LOGO[s]
  ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={LOGO[s]!} alt="" width={size} height={size} className="shrink-0 object-contain" />
  : <KindArt k={s === "gsc" ? "web" : s === "ub" ? "citations" : "report"} size={size} />);

// Traer datos: de un cliente o de todos
export async function pullData(client?: string, force = true): Promise<{ done: number; errs: number } | null> {
  const r = await fetch("/api/seo/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client, force }) }).catch(() => null);
  return r?.ok ? await r.json().catch(() => null) : null;
}
export function usePull(say: (m: string) => void, after: () => void) {
  const t = useTranslations("seo.cx");
  const [busy, setBusy] = useState(false), on = useRef(false), done = useRef(after); done.current = after;
  const pull = useCallback(async (client?: string) => {
    if (on.current) return;
    on.current = true; setBusy(true);
    const r = await pullData(client);
    on.current = false; setBusy(false);
    say(!r ? t("pullFail") : r.errs ? t("pulledBad", { n: r.done }) : t("pulled", { n: r.done })); done.current();
  }, [say, t]);
  return { busy, pull };
}
// Datos de más de 20 horas: se traen solos, sin estorbar. Primero se le pregunta a la base, así no se gasta Vercel si todo está al día.
let asked = "";
export function useAutoPull(company: string, after?: () => void) {
  const cb = useRef(after); cb.current = after;
  useEffect(() => {
    const key = `${company}-${Math.floor(Date.now() / 36e5)}`; if (asked === key) return; asked = key;
    createClient().rpc("seo_stale", { p_company: company }).then(({ data }) => { if (data === true) pullData(undefined, false).then((r) => { if (r?.done) cb.current?.(); }); });
  }, [company]);
}

// Qué cuenta es de este cliente en cada herramienta conectada
export function useSourceSave(clientId: string) {
  const tc = useTranslations("common");
  return useCallback(async (p: Record<string, unknown>): Promise<string | null> => { const { error } = await createClient().rpc("seo_source_save", { p_client: clientId, p }); return error ? tc("cantSave") : null; }, [clientId, tc]);
}
export const connected = (d: Pick<ConnectData, "tools">, s: Src) => (s === "lf" ? Boolean(d.tools.localfalcon) : Boolean(d.tools.google?.parts[s]));
export function MapWindow({ d, client, onClose, onSaved }: { d: ConnectData; client: { id: string; name: string } & Record<Src, string | null>; onClose: () => void; onSaved: (changed: boolean) => void }) {
  const t = useTranslations("seo.cx"), tc = useTranslations("common");
  const [v, setV] = useState<Record<Src, string>>({ gsc: client.gsc ?? "", ga4: client.ga4 ?? "", lf: client.lf ?? "" });
  const save = useSourceSave(client.id), w = useWin(save, onClose), use = SRCS.filter((s) => connected(d, s));
  const options = (s: Src) => { const l = d.list[s] ?? [], cur = client[s];
    return [{ value: "", label: t("empty") }, { value: "none", label: t("notUsed") }, ...(cur && cur !== "none" && !l.some((x) => x.id === cur) ? [{ value: cur, label: cur, hint: t("gone") }] : []), ...l.map((x) => ({ value: x.id, label: x.name, hint: s === "gsc" ? undefined : x.sub, search: `${x.sub ?? ""} ${x.url ?? ""}` }))]; };
  return (
    <Win title={t("mapT", { x: client.name })} sub={t("mapS")} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")}
      onSubmit={async () => { const p = Object.fromEntries(use.filter((s) => v[s] !== (client[s] ?? "")).map((s) => [s, v[s] || null])); if (!Object.keys(p).length) return onClose(); if (!(await w.run(p))) onSaved(Object.values(p).some((x) => x && x !== "none")); }}>
      {use.map((s) => <div key={s}><p className={`flex items-center gap-2 ${sLabel}`}><ToolLogo s={s} size={20} />{t(s)}</p><SearchSelect value={v[s]} options={options(s)} ariaLabel={t(s)} onChange={(x) => { setV({ ...v, [s]: x }); w.setErr(""); }} /></div>)}
      <p className={sSub}>{t("mapHint")}</p>
      {(use.includes("gsc") || use.includes("ga4")) && <p className="text-[13.5px]">{t("cantSee")} <Link prefetch={false} href="/dashboard/marketing/connections/steps" className={sLink}>{t("askIt")}</Link></p>}
    </Win>
  );
}
export const nameIn = (list: Pick3[] | undefined, id: string | null) => list?.find((x) => x.id === id)?.name ?? id;

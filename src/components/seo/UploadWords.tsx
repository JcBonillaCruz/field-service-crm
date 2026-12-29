"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { parseCsv } from "@/lib/csv";
import { readXlsx } from "@/lib/xlsx-read";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import { Col, fileRows, guessCols, headRow } from "@/lib/seo-data";
import { Icon, sLabel, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { Win, useWin } from "@/components/seo/SeoWin";

const COLS: Col[] = ["k", "vol", "pos", "d"];
// =====================================================================
// Paso M.5c · Subir el Excel o CSV de cualquier herramienta. Se lee en el navegador: a la base solo llegan palabra, búsquedas, posición y fecha.
// =====================================================================
export default function UploadWords({ clients, client: clientIn, today, onClose, onSaved }: { clients: { id: string; name: string }[]; client?: string; today: string; onClose: () => void; onSaved: (msg: string, client: string) => void }) {
  const t = useTranslations("seo.up"), tc = useTranslations("common"), f = useSeoFmt(today);
  const [client, setClient] = useState(clientIn ?? (clients.length === 1 ? clients[0].id : ""));
  const [file, setFile] = useState<{ name: string; head: string[]; rows: string[][] } | null>(null);
  const [cols, setCols] = useState<Record<Col, number>>({ k: -1, vol: -1, pos: -1, d: -1 });
  const input = useRef<HTMLInputElement>(null), count = useRef(0);
  const w = useWin(async (p) => { const { data, error } = await createClient().rpc("seo_file_save", { p_client: client, p }); count.current = Number(data) || 0; return error ? tc("cantSave") : null; }, onClose);
  const got = useMemo(() => (file ? fileRows(file.rows, cols, today) : null), [file, cols, today]);
  async function read(x: File | undefined) {
    if (!x) return;
    w.setErr("");
    if (x.size > 5 * 1024 * 1024) return w.setErr(t("eBig"));
    let all: string[][];
    try { all = /\.xlsx$/i.test(x.name) ? await readXlsx(x) : /\.(csv|tsv|txt)$/i.test(x.name) ? parseCsv(await text(x)) : []; } catch { return w.setErr(t("eRead")); }
    if (!all.length) return w.setErr(/\.(xlsx|csv|tsv|txt)$/i.test(x.name) ? t("eEmpty") : t("eRead"));
    const h = headRow(all), head = all[h].map((c, i) => c.trim() || `${i + 1}`), rows = all.slice(h + 1);
    if (!rows.length) return w.setErr(t("eEmpty"));
    setFile({ name: x.name, head, rows }); setCols(guessCols(head));
  }
  async function submit() {
    if (!client) return w.setErr(t("eClient"));
    if (!file || !got) return w.setErr(t("eFile"));
    if (cols.k < 0) return w.setErr(t("eK"));
    if (cols.vol < 0 && cols.pos < 0) return w.setErr(t("eVal"));
    if (!got.rows.length) return w.setErr(t("eEmpty"));
    if (!(await w.run({ name: file.name, rows: got.rows.slice(0, 2000) }))) onSaved(t("saved", { n: count.current }), client);
  }
  const td = "border-t border-[#edf1f3] py-2 pr-3 align-top";
  return (
    <Win title={t("title")} sub={t("sub")} onClose={onClose} busy={w.busy} err={w.err} save={t("save")} onSubmit={submit} width={640}>
      {!clientIn && <div><p className={sLabel}>{t("client")}</p><SearchSelect value={client} options={clients.map((c) => ({ value: c.id, label: c.name }))} ariaLabel={t("client")} onChange={(x) => { setClient(x); w.setErr(""); }} /></div>}
      <div className="flex flex-wrap items-center gap-3"><input ref={input} type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" aria-label={t("pick")} onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} /><button type="button" onClick={() => input.current?.click()} className={sSec}><Icon n="up" />{t(file ? "change" : "pick")}</button>{file && <span className="min-w-0 break-all text-[13.5px] font-medium">{file.name}</span>}</div>
      {file && got && <>
        <div><p className={sLabel}>{t("cols")}</p><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{COLS.map((c) => <div key={c}><p className={`mb-1 ${sSub}`}>{t(c)}</p><SelectMenu value={String(cols[c])} ariaLabel={t(c)} options={[{ value: "-1", label: t("noCol") }, ...file.head.map((h, i) => ({ value: String(i), label: h }))]} onChange={(x) => { setCols({ ...cols, [c]: Number(x) }); w.setErr(""); }} /></div>)}</div></div>
        {cols.k >= 0 && <div><p className={sLabel}>{t("sample")}: {t("rows", { n: Math.min(2000, got.rows.length) })}</p>
          <table className="w-full text-left text-[13px]"><thead><tr className="text-[12.5px] text-[#55657a]">{COLS.map((c) => <th key={c} scope="col" className="pb-1.5 pr-3 font-semibold">{t(c)}</th>)}</tr></thead>
            <tbody>{got.rows.slice(0, 4).map((r, i) => <tr key={i}><td className={`break-words font-medium ${td}`}>{r.k}</td><td className={`tabular-nums ${td}`}>{r.vol?.toLocaleString("en-US") ?? "—"}</td><td className={`tabular-nums ${td}`}>{r.pos ?? "—"}</td><td className={`whitespace-nowrap ${td}`}>{f.short(r.d)}</td></tr>)}</tbody></table>
          <p className={`mt-2 ${sSub}`}>{[cols.d < 0 ? t("noDate") : "", got.skipped ? `${t("skipped", { n: got.skipped })}.` : "", got.rows.length > 2000 ? t("max") : ""].filter(Boolean).join(" ")}</p></div>}
      </>}
    </Win>
  );
}
// Semrush, Ahrefs y Google exportan a veces en UTF-16
async function text(x: File) {
  const b = await x.arrayBuffer(), u = new Uint8Array(b);
  return new TextDecoder(u[0] === 0xff && u[1] === 0xfe ? "utf-16le" : u[0] === 0xfe && u[1] === 0xff ? "utf-16be" : "utf-8").decode(b);
}

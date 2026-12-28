"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { EXT, SeoFile, isImg, prepare } from "@/lib/seo-portal";
import { Icon, sSub } from "@/components/seo/SeoBits";

// Paso M.5b · Adjuntar fotos y PDF (lado de la agencia): suben al almacén privado del cliente antes de mandar
export type Attach = { list: SeoFile[]; busy: boolean; add: (f: File[]) => void; drop: (p: string) => void; clear: () => void };
export function useAttach(companyId: string, clientId: string, say: (m: string) => void): Attach {
  const t = useTranslations("seo");
  const [list, setList] = useState<SeoFile[]>([]);
  const [busy, setBusy] = useState(false);
  const add = async (files: File[]) => {
    if (!files.length || busy) return;
    if (files.length + list.length > 10) return say(t("msg.eMax"));
    setBusy(true);
    for (const file of files) {
      const r = await prepare(file);
      if (typeof r === "string") { say(t(r === "big" ? "msg.eBig" : "msg.eType")); continue; }
      const path = `${companyId}/${clientId}/a-${crypto.randomUUID()}.${EXT[r.mime] ?? "jpg"}`;
      const { error } = await createClient().storage.from("seo-files").upload(path, r.blob, { contentType: r.mime });
      if (error) { say(t("msg.eUp")); continue; }
      setList((l) => [...l, { path, name: r.name, mime: r.mime, url: URL.createObjectURL(r.blob) }]);
    }
    setBusy(false);
  };
  return { list, busy, add, drop: (p) => setList((l) => l.filter((x) => x.path !== p)), clear: () => setList([]) };
}
export function AttachButton({ at, label, text }: { at: Attach; label: string; text?: boolean }) {
  return <label title={label} className={`flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-[13.5px] font-semibold text-[#0f766e] transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#0f766e] hover:text-[#0b1f3a] ${text ? "min-h-[40px] w-fit" : "h-10 w-9"} ${at.busy ? "opacity-60" : ""}`}><input type="file" multiple accept="image/*,application/pdf" aria-label={label} disabled={at.busy} className="sr-only" onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; at.add(l); }} /><Icon n="clip" size={21} />{text && label}</label>;
}
export function Attached({ at }: { at: Attach }) {
  const t = useTranslations("seo");
  if (!at.list.length && !at.busy) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2.5">
      {at.list.map((f) => <li key={f.path} className="relative">{isImg(f) ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.url} alt={f.name} className="h-14 w-14 rounded-xl border border-[#e3e9ec] object-cover" /> : <span className="flex h-14 max-w-[200px] items-center gap-2 rounded-xl border border-[#cfd8dd] px-3 text-[13px]"><Icon n="file" size={17} /><span className="truncate">{f.name}</span></span>}
        <button type="button" onClick={() => at.drop(f.path)} aria-label={`${t("msg.remove")}: ${f.name}`} className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0b1f3a] text-white"><Icon n="x" size={11} width={2.6} /></button></li>)}
      {at.busy && <li role="status" className={sSub}>{t("msg.uploading")}</li>}
    </ul>
  );
}

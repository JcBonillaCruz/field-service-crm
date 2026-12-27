"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import PopLayer from "@/components/jobs/forms/PopLayer";

type Match = { id: string; name: string; phone: string | null; email: string | null; by_phone: boolean; by_email: boolean };

// Convertir un prospecto en cliente. Primero busca si ya existe uno con el mismo teléfono o correo:
// si lo hay, la persona decide a cuál ligarlo. Nada se vuelve a escribir y nada se duplica.
export default function ConvertDialog({ leadId, name, onClose, onDone }: { leadId: string; name: string; onClose: () => void; onDone: (customerId: string) => void }) {
  const t = useTranslations("prospects");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [pick, setPick] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    createClient().rpc("prospect_matches", { p_lead: leadId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setErr(t("eConvert")); setMatches([]); return; }
      const m = (data ?? []) as Match[];
      setMatches(m); setPick(m[0]?.id ?? "new");
    });
    return () => { alive = false; };
  }, [leadId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function go() {
    setBusy(true); setErr("");
    const { data, error } = await createClient().rpc("prospect_convert", { p_lead: leadId, p_customer: pick === "new" ? null : pick, p_new: pick === "new" && Boolean(matches?.length) });
    setBusy(false);
    if (error || !data) return setErr(t("eConvert"));
    onDone((data as { customer_id: string }).customer_id);
  }
  const row = (id: string, title: string, sub: string) => (
    <label key={id} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors ${pick === id ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 hover:border-slate-300"}`}>
      <input type="radio" name="bp-match" checked={pick === id} onChange={() => setPick(id)} className="mt-1 h-4 w-4 accent-[#0f766e]" />
      <span className="min-w-0"><span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{title}</span><span className="block text-[13px] text-slate-500">{sub}</span></span>
    </label>
  );
  return (
    <PopLayer onClose={onClose} label={t("convert")} className="items-center justify-center bg-[#0b1f3a]/75 p-4">
      <div className="max-h-full w-full max-w-[520px] overflow-y-auto rounded-[22px] bg-white p-6 shadow-[0_30px_80px_rgba(0,0,0,0.35)] animate-[bp-pop-in_0.2s_ease-out]">
        <h2 className="text-[18px] font-semibold text-[#0b1f3a]">{t("convertQ", { name })}</h2>
        {matches === null ? <p className="mt-4 text-[14px] text-slate-500">{t("checking")}</p> : matches.length ? (<>
          <p className="mt-1 text-[14px] text-slate-600">{t("matchHint")}</p>
          <div className="mt-4 space-y-2">
            {matches.map((m) => row(m.id, t("linkTo", { name: m.name }), [m.by_phone && m.by_email ? t("sameBoth") : m.by_phone ? t("samePhone") : t("sameEmail"), m.phone, m.email].filter(Boolean).join(" · ")))}
            {row("new", t("other"), t("otherHint"))}
          </div>
        </>) : <p className="mt-1 text-[14px] text-slate-600">{t("convertHint")}</p>}
        <ul className="mt-4 space-y-1.5 rounded-xl bg-slate-50 px-4 py-3 text-[13.5px] text-slate-600">
          {(["m1", "m2", "m3"] as const).map((k) => <li key={k} className="flex gap-2"><svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m4 10.5 4 4 8-9" /></svg>{t(k)}</li>)}
        </ul>
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13.5px] text-red-700">{err}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl px-4 text-[14.5px] font-medium text-slate-500 hover:bg-slate-50">{t("cancel")}</button>
          <button type="button" onClick={go} disabled={busy || matches === null || !pick} className="min-h-[44px] rounded-xl bg-[#0b1f3a] px-5 text-[14.5px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-60">{busy ? t("saving") : pick && pick !== "new" ? t("link") : t("convert")}</button>
        </div>
      </div>
    </PopLayer>
  );
}

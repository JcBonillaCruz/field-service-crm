"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { PayFrequency, PayrollSettings, capFor, nextPayDay, payDayAt } from "@/lib/payroll-settings";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import PayWindow, { H, Lbl, NumBox, White } from "@/components/team/payroll/PayWindow";
import { usePayTx } from "@/components/team/payroll/usePayTx";

// Paso N.1b · Configuración de nómina: cuándo se paga, horas extra, porcentajes y tope anual del Seguro Social
export default function PayrollSettingsWindow({ companyId, settings, today, onClose, onDone }: { companyId: string; settings: PayrollSettings; today: string; onClose: () => void; onDone: (m: string) => void }) {
  const t = useTranslations("payHome");
  const { t: tp, fx, err } = usePayTx();
  const year = Number(today.slice(0, 4));
  const [freq, setFreq] = useState<PayFrequency>(settings.frequency);
  const [first, setFirst] = useState(settings.first_pay_date ?? "");
  const [v, setV] = useState(() => ({ after: String(settings.ot_after), mult: String(settings.ot_mult), se: String(settings.ss_employee), sr: String(settings.ss_employer), me: String(settings.medicare_employee), mr: String(settings.medicare_employer), cap: String(capFor(settings, year)), capPrev: String(capFor(settings, year - 1)) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const next = first ? nextPayDay({ frequency: freq, first_pay_date: first }, today) : null;
  const following = next ? [0, 1, 2].map((k) => payDayAt({ frequency: freq }, next, k)) : [];
  async function save() {
    const n = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)])) as Record<keyof typeof v, number>;
    if (!first) return setError(t("eFirst"));
    if (Object.values(v).some((x) => x.trim() === "") || Object.values(n).some((x) => !Number.isFinite(x)) || n.after <= 0 || n.after > 168 || n.mult < 1 || n.mult > 5 || [n.se, n.sr, n.me, n.mr].some((x) => x > 100)) return setError(t("eNumbers"));
    setBusy(true); setError("");
    const { error: e } = await createClient().rpc("payroll_settings_save", { p_company: companyId, p: { frequency: freq, first_pay_date: first, ot_after: n.after, ot_mult: n.mult, ss_employee: n.se, ss_employer: n.sr, medicare_employee: n.me, medicare_employer: n.mr, ss_caps: { [year]: n.cap, [year - 1]: n.capPrev } } });
    setBusy(false);
    if (e) return setError(err(e));
    onDone(t("settingsSaved"));
  }
  return (
    <PayWindow title={t("settingsTitle")} width={900} onClose={onClose} busy={busy} error={error} cancel={tp("cancel")} save={busy ? tp("saving") : t("save")} onSave={save}>
      <div className="grid gap-3.5 md:grid-cols-2">
        <White><H>{t("calendar")}</H>
          <div className="mt-1.5 flex flex-wrap gap-3">
            <Lbl t={t("howOften")} w="w-full max-w-[15rem]"><SelectMenu ariaLabel={t("howOften")} value={freq} onChange={(x) => setFreq(x as PayFrequency)} options={(["week", "2weeks", "month"] as const).map((k) => ({ value: k, label: t(`f_${k}`) }))} /></Lbl>
            <Lbl t={t("firstDay")} w="w-[11.5rem]"><DatePicker value={first} onChange={setFirst} /></Lbl>
          </div>
          <p className="mt-2 text-[12.5px] text-slate-600">{following.length ? t("nextDays", { d: following.map((d) => fx.fmtD(d)).join(" · ") }) : t("firstHint")}</p></White>
        <White><H>{t("overtime")}</H>
          <div className="mt-1.5 flex flex-wrap gap-3">
            <Lbl t={t("after")}><NumBox value={v.after} onChange={set("after")} label={t("after")} suf="h" /></Lbl>
            <Lbl t={t("paidAt")}><NumBox value={v.mult} onChange={set("mult")} label={t("paidAt")} suf="×" /></Lbl>
          </div>
          <p className="mt-2 text-[12.5px] text-slate-600">{t("otHint")}</p></White>
        <White><H hint={t("taxHint")}>{t("taxes")}</H>
          <div className="grid grid-cols-2 gap-3">
            {([["se", "ssEmp"], ["sr", "ssCo"], ["me", "mcEmp"], ["mr", "mcCo"]] as const).map(([k, l]) => <Lbl key={k} t={t(l)}><NumBox value={v[k]} onChange={set(k)} label={t(l)} suf="%" w="w-full max-w-[9rem]" /></Lbl>)}
          </div></White>
        <White><H hint={t("capHint")}>{t("cap")}</H>
          <div className="grid grid-cols-2 gap-3">
            <Lbl t={t("capOf", { y: String(year) })}><NumBox value={v.cap} onChange={set("cap")} label={t("capOf", { y: String(year) })} pre="$" w="w-full max-w-[9rem]" /></Lbl>
            <Lbl t={t("capOf", { y: String(year - 1) })}><NumBox value={v.capPrev} onChange={set("capPrev")} label={t("capOf", { y: String(year - 1) })} pre="$" w="w-full max-w-[9rem]" /></Lbl>
          </div>
          <p className="mt-2 text-[12.5px] text-slate-600">{t("capSource")}</p></White>
      </div>
      <p className="text-[12.5px] text-slate-600">{t("disclaimer")}</p>
    </PayWindow>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import type { Role } from "@/lib/types";

// =====================================================================
// Paso 8 · Ajustes → Asistente IA (conector MCP).
// La dirección del conector, el paso a paso para Claude y ChatGPT, ejemplos de preguntas,
// lo que la IA puede y no puede hacer, y las apps de IA conectadas (con "Quitar acceso").
// =====================================================================
type Grant = { client: { id: string; name: string; uri: string; logo_uri: string }; scopes: string[]; granted_at: string };

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <section className={`rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 ${className}`}>{children}</section>
);
const H = ({ children }: { children: React.ReactNode }) => <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{children}</h3>;

type AiSet = { enabled: boolean; allow_technicians: boolean; allow_send: boolean };

function Toggle({ on, onChange, disabled, label, sub }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; sub: string }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium text-[#0b1f3a]">{label}</p>
        <p className="text-[12.5px] leading-snug text-slate-500">{sub}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}

export default function AiConnector({ url, role, companyId, companyName, initial }: { url: string; role: Role | null; companyId: string | null; companyName: string; initial: AiSet }) {
  const t = useTranslations("aiConnect");
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [gErr, setGErr] = useState(false);
  const [busy, setBusy] = useState("");
  const office = role === "owner" || role === "manager" || role === "office";
  const boss = role === "owner" || role === "manager";
  const [set, setSet] = useState<AiSet>(initial);
  const [note, setNote] = useState("");
  async function save(patch: Partial<AiSet>) {
    if (!companyId || !boss) return;
    const next = { ...set, ...patch };
    setSet(next); setNote("");
    const { error } = await createClient().from("company_ai_settings").upsert({ company_id: companyId, ...next, updated_at: new Date().toISOString() });
    if (error) { setSet(set); setNote(t("saveErr")); return; }
    setNote(t("saved")); setTimeout(() => setNote(""), 1600);
  }

  async function load() {
    const { data, error } = await createClient().auth.oauth.listGrants();
    if (error) { setGErr(true); setGrants([]); return; }
    setGErr(false); setGrants((data ?? []) as Grant[]);
  }
  useEffect(() => { load(); }, []);

  async function copy() {
    try { await navigator.clipboard.writeText(url); } catch {
      const i = document.createElement("textarea"); i.value = url; document.body.appendChild(i); i.select(); document.execCommand("copy"); i.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  }
  async function revoke(g: Grant) {
    if (!(await askConfirm({ title: t("revokeQ", { app: g.client.name || t("anAi") }), message: t("revokeMsg"), confirmLabel: t("revoke"), tone: "danger" }))) return;
    setBusy(g.client.id);
    await createClient().auth.oauth.revokeGrant({ clientId: g.client.id });
    setBusy(""); load();
  }

  const claude = [t("c1"), t("c2"), t("c3", { url }), t("c4"), t("c5")];
  const gpt = [t("g1"), t("g2"), t("g3", { url }), t("g4"), t("g5")];
  const asks = office ? [t("q1"), t("q2"), t("q3"), t("q4"), t("q5"), t("q6")] : [t("qt1"), t("qt2"), t("qt3")];
  const can = office ? [t("can1"), t("can2"), t("can3"), t("can4")] : [t("canT1"), t("canT2")];
  const fmt = (v: string) => new Date(v).toLocaleDateString(locale === "es" ? "es-MX" : "en-US", { month: "short", day: "numeric", year: "numeric" });

  const Steps = ({ list }: { list: string[] }) => (
    <ol className="mt-3 space-y-2.5">
      {list.map((s, i) => (
        <li key={i} className="flex gap-3 text-[14px] leading-snug text-slate-700">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e9f7f4] text-[12px] font-semibold text-[#0f766e]">{i + 1}</span>
          <span className="min-w-0 break-words pt-0.5">{s}</span>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-4 px-4 py-5 sm:px-7 sm:py-6">
      <Card>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#e2f3ef] to-[#c7ece3] text-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM5 15l.7 1.6 1.6.7-1.6.7L5 19.6l-.7-1.6-1.6-.7 1.6-.7z" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <H>{t("title")}</H>
            <p className="mt-0.5 text-[13.5px] leading-snug text-slate-500">{t("intro")}</p>
          </div>
        </div>
        <p className="mb-1.5 mt-4 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-400">{t("urlLabel")}</p>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#f8fafb] py-1.5 pl-3 pr-1.5">
          <code className="min-w-0 flex-1 truncate text-[14px] text-[#0b1f3a]">{url}</code>
          <button type="button" onClick={copy}
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors ${copied ? "bg-[#dcf2ec] text-[#0b5e57]" : "bg-[#0f766e] text-white hover:bg-[#0c5f59]"}`}>
            {copied ? t("copied") : t("copy")}
          </button>
        </div>
        <p className="mt-2 text-[12.5px] text-slate-500">{t("free")}</p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><H>{t("claudeTitle")}</H><Steps list={claude} /><p className="mt-3 text-[12.5px] text-slate-500">{t("claudeNote")}</p></Card>
        <Card><H>{t("gptTitle")}</H><Steps list={gpt} /><p className="mt-3 text-[12.5px] text-slate-500">{t("gptNote")}</p></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <H>{t("asksTitle")}</H>
          <ul className="mt-3 space-y-2">
            {asks.map((q) => <li key={q} className="rounded-xl bg-[#f6f8f9] px-3 py-2 text-[14px] text-slate-700">“{q}”</li>)}
          </ul>
        </Card>
        <Card>
          <H>{t("canTitle")}</H>
          <ul className="mt-3 space-y-2">
            {can.map((x) => (
              <li key={x} className="flex gap-2.5 text-[14px] leading-snug text-slate-700">
                <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>{x}
              </li>
            ))}
            <li className="flex gap-2.5 text-[14px] leading-snug text-slate-700">
              <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M5 15 15 5" /></svg>{t("never")}
            </li>
          </ul>
          <p className="mt-3 text-[12.5px] text-slate-500">{t("privacy")}</p>
        </Card>
      </div>

      {boss && companyId && (
        <Card>
          <div className="flex items-center justify-between gap-3"><H>{t("ownerTitle")}</H>{note && <span className="text-[12.5px] text-slate-500">{note}</span>}</div>
          <p className="mt-0.5 text-[12.5px] text-slate-500">{t("ownerSub", { company: companyName })}</p>
          <div className="mt-2 divide-y divide-slate-100">
            <Toggle on={set.enabled} onChange={(v) => save({ enabled: v })} label={t("optOn")} sub={t("optOnSub")} />
            <Toggle on={set.allow_technicians} disabled={!set.enabled} onChange={(v) => save({ allow_technicians: v })} label={t("optTech")} sub={t("optTechSub")} />
            <Toggle on={set.allow_send} disabled={!set.enabled} onChange={(v) => save({ allow_send: v })} label={t("optSend")} sub={t("optSendSub")} />
          </div>
        </Card>
      )}

      <Card>
        <H>{t("safeTitle")}</H>
        <ul className="mt-3 space-y-2">
          {[t("safe1"), t("safe2"), t("safe3"), t("safe4")].map((x) => (
            <li key={x} className="flex gap-2.5 text-[14px] leading-snug text-slate-700">
              <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 2.5 4 5v4.5c0 4 2.6 6.6 6 7.5 3.4-.9 6-3.5 6-7.5V5zM7.5 10l2 2 3.5-4" /></svg>{x}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <H>{t("connectedTitle")}</H>
        {grants === null && <p className="mt-3 text-[14px] text-slate-500">{t("loading")}</p>}
        {grants !== null && !grants.length && <p className="mt-3 text-[14px] text-slate-500">{gErr ? t("notReady") : t("none")}</p>}
        {grants !== null && grants.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100">
            {grants.map((g) => (
              <li key={g.client.id} className="flex items-center gap-3 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#f1f5f7] text-[13px] font-semibold text-slate-500">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {g.client.logo_uri ? <img src={g.client.logo_uri} alt="" className="h-6 w-6 object-contain" /> : (g.client.name || "AI").slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-medium text-[#0b1f3a]">{g.client.name || t("anAi")}</p>
                  <p className="text-[12.5px] text-slate-500">{t("since", { d: fmt(g.granted_at) })}</p>
                </div>
                <button type="button" onClick={() => revoke(g)} disabled={busy === g.client.id}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                  {busy === g.client.id ? t("wait") : t("revoke")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

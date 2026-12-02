"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import AdminIcon from "@/components/admin/AdminIcon";

const input = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[14.5px] outline-none focus:border-[#14a39a]";

export default function MessageForm({ companies }: { companies: { id: string; name: string }[] }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [to, setTo] = useState("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [app, setApp] = useState(true);
  const [mail, setMail] = useState(false);
  const [tone, setTone] = useState("info");
  const [days, setDays] = useState("14");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send() {
    if (!title.trim() || !body.trim()) { setMsg({ ok: false, text: t("fillMessage") }); return; }
    if (!app && !mail) { setMsg({ ok: false, text: t("pickChannel") }); return; }
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/notice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company: to, title, body, via_app: app, via_email: mail, tone, days: Number(days) }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) { setMsg({ ok: true, text: j.message || t("saved") }); setTitle(""); setBody(""); router.refresh(); }
    else setMsg({ ok: false, text: j.error || t("error") });
  }
  const chk = (on: boolean) => `flex flex-1 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[14px] font-semibold transition-colors ${on ? "border-[#14a39a] bg-[#f3fbf8] text-[#0f766e]" : "border-slate-200 text-slate-600 hover:border-slate-300"}`;

  return (
    <div className="space-y-3">
      <label className="block text-[13px] text-slate-600">{t("sendTo")}
        <select className={input} value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="all">{t("toAll")}</option>
          <option value="trial">{t("toTrial")}</option>
          <option value="paying">{t("toPaying")}</option>
          <option value="lifetime">{t("toLifetime")}</option>
          <optgroup label={t("oneCompany")}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
        </select>
      </label>
      <input className={input} placeholder={t("msgTitle")} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea rows={5} className={`${input} h-auto py-2`} placeholder={t("msgBody")} value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex gap-2">
        <button type="button" onClick={() => setApp(!app)} className={chk(app)}><AdminIcon name="bell" size={17} />{t("viaApp")}{app && <AdminIcon name="check" size={15} className="ml-auto" />}</button>
        <button type="button" onClick={() => setMail(!mail)} className={chk(mail)}><AdminIcon name="mail" size={17} />{t("viaEmail")}{mail && <AdminIcon name="check" size={15} className="ml-auto" />}</button>
      </div>
      {app && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[13px] text-slate-600">{t("tone")}
            <select className={input} value={tone} onChange={(e) => setTone(e.target.value)}>
              <option value="info">{t("toneInfo")}</option><option value="success">{t("toneGood")}</option><option value="warning">{t("toneWarn")}</option>
            </select>
          </label>
          <label className="text-[13px] text-slate-600">{t("showFor")}
            <select className={input} value={days} onChange={(e) => setDays(e.target.value)}>
              {["3", "7", "14", "30"].map((d) => <option key={d} value={d}>{t("nDays", { n: Number(d) })}</option>)}
            </select>
          </label>
        </div>
      )}
      <button type="button" onClick={send} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-4 py-2.5 text-[14.5px] font-semibold text-white hover:bg-[#0c5f59] disabled:opacity-50"><AdminIcon name="send" size={16} />{t("send")}</button>
      {msg && <p className={`text-[13.5px] font-medium ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}

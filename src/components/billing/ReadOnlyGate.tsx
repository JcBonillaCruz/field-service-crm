"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import PlanPicker, { PlanPickerButton } from "@/components/billing/PlanPicker";
import { FORM_EVENT } from "@/lib/form-window";
import { PLAN_ENDED, isCreateLink, isWriteCall } from "@/lib/plan-lock";

type Picker = React.ComponentProps<typeof PlanPickerButton>["data"];

// =====================================================================
// Paso N.2 · La prueba o el plan se acabó: todo se ve y se descarga, nada se agrega ni se cambia.
// - Botón anaranjado que titila en la barra de arriba (en celular, una línea debajo de la barra): al pasar el mouse o tocarlo sale el mensaje
//   con "Elegir plan y pagar" y "Descargar mi información".
// - Si tocan crear, editar o guardar, sale una ventana que lo explica (la base de datos es la que de verdad lo impide).
// =====================================================================
export default function ReadOnlyGate({ date, trial, unpaid = false, canPay, picker, phone, methods }: { unpaid?: boolean; date: string; trial: boolean; canPay: boolean; picker: Picker | null; phone: string; methods: string }) {
  const t = useTranslations("readOnly");
  const paying = (usePathname() ?? "").startsWith("/dashboard/billing"); // la pantalla de pagar se queda encendida
  const [pop, setPop] = useState<"" | "stop" | "download">("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<"" | "ok" | "err">("");
  const touched = useRef(0); // los guardados automáticos de fondo no abren la ventana
  const ended = useRef(0);
  const close = useCallback(() => setPop(""), []);
  const [slot, setSlot] = useState<HTMLElement | null>(null); // el lugar en la barra de arriba (AppHeader)
  useEffect(() => setSlot(document.getElementById("bp-plan-slot")), []);
  const [tip, setTip] = useState(false);
  const [plans, setPlans] = useState(false);
  const wait = useRef<ReturnType<typeof setTimeout>>();
  const show = () => { clearTimeout(wait.current); setTip(true); };
  const hide = () => { clearTimeout(wait.current); wait.current = setTimeout(() => setTip(false), 180); };
  useEffect(() => () => clearTimeout(wait.current), []);
  useEffect(() => {
    if (!tip) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setTip(false); };
    const out = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.("[data-plan-tip]")) setTip(false); };
    window.addEventListener("keydown", esc); window.addEventListener("pointerdown", out);
    return () => { window.removeEventListener("keydown", esc); window.removeEventListener("pointerdown", out); };
  }, [tip]);

  useEffect(() => {
    const stop = () => setPop("stop");
    const onTouch = () => { touched.current = Date.now(); };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const u = new URL(a.href, window.location.origin);
      if (u.origin !== window.location.origin || !isCreateLink(u)) return;
      e.preventDefault(); e.stopPropagation(); stop();
    };
    const onForm = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); stop(); };
    window.addEventListener("pointerdown", onTouch, true);
    window.addEventListener("keydown", onTouch, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener(FORM_EVENT, onForm, true);
    const realAlert = window.alert;
    window.alert = (m) => { if (Date.now() - ended.current > 2000) realAlert.call(window, m); };
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const byHand = Date.now() - touched.current < 6000;
      if (url.origin === window.location.origin && isWriteCall(url.pathname, method)) {
        if (byHand) stop();
        return new Response(JSON.stringify({ error: PLAN_ENDED }), { status: 402, headers: { "Content-Type": "application/json" } });
      }
      const r = await real(input, init);
      if (!r.ok && byHand && url.pathname.startsWith("/rest/v1/") && !/touch_presence|tech_ping|_read$|_ensure|_run$/.test(url.pathname)) {
        // Se lee antes de regresar la respuesta: así el aviso de la pantalla ("no se pudo borrar") ya no sale encima de esta ventana
        if ((await r.clone().text().catch(() => "")).includes(PLAN_ENDED)) { ended.current = Date.now(); stop(); }
      }
      return r;
    };
    return () => {
      window.fetch = real; window.alert = realAlert;
      window.removeEventListener("pointerdown", onTouch, true);
      window.removeEventListener("keydown", onTouch, true);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener(FORM_EVENT, onForm, true);
    };
  }, []);

  async function download() {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/dashboard/my-data/export");
      if (!r.ok) throw new Error(String(r.status));
      const a = document.createElement("a"), url = URL.createObjectURL(await r.blob());
      a.href = url; a.download = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "BrightPro.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMsg("ok");
    } catch { setMsg("err"); }
    setBusy(false);
  }

  const dark = "inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl bg-[#0b1f3a] px-5 text-[14.5px] font-bold text-white transition-colors hover:bg-[#152b4d]";
  const light = "inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl border border-[#cbd5df] bg-white px-5 text-[14.5px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a]";
  const pay = canPay && (picker ? <PlanPickerButton data={picker} label={t("pay")} className={dark} /> : <a href="/dashboard/billing" className={dark}>{t("pay")}</a>);
  const title = t(unpaid ? "unpaidTitle" : trial ? "trialTitle" : "planTitle");
  const choose = () => { setTip(false); if (picker) setPlans(true); else window.location.href = "/dashboard/billing"; };
  const pill = "bp-alert inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#c9531c] font-semibold text-white transition-colors hover:bg-[#ad4514]";
  const clock = <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  const message = (
    <>
      <p className="hidden text-[17px] font-bold text-[#0b1f3a] lg:block">{title}</p>
      <p className="text-[14.5px] leading-snug text-[#3f4f63] lg:mt-1">{unpaid ? t("unpaidText") : t(canPay ? "text" : "teamText", { date })}</p>
      {canPay && (
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" onClick={choose} className={dark}>{t("pay")}</button>
          <button type="button" onClick={() => { setTip(false); setMsg(""); setPop("download"); }} className={light}>{t("download")}</button>
        </div>
      )}
    </>
  );
  return (
    <>
      {/* El sistema se ve apagado (gris) pero todo se puede tocar y leer. Encendidos: este aviso, la barra de arriba (Ayuda y campanita) y las ventanas */}
      {!paying && <div aria-hidden="true" className="bp-off pointer-events-none fixed inset-0 z-[25]" />}
      {/* Computadora: en la barra de arriba */}
      {slot && createPortal(
        <div role="status" data-plan-tip="" className="relative flex items-center gap-2" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) hide(); }}>
          <button type="button" onClick={show} aria-expanded={tip} className={`${pill} h-10 px-3.5 text-[14px]`}><span className="hidden xl:block">{clock}</span><span className="hidden xl:inline">{title}</span><span className="xl:hidden">{t(unpaid ? "unpaidShort" : trial ? "trialShort" : "planTitle")}</span></button>
          {canPay && <button type="button" onClick={choose} className="hidden h-10 items-center whitespace-nowrap rounded-full bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] min-[1700px]:inline-flex">{t("pay")}</button>}
          {tip && (
            <div className="absolute left-1/2 top-full z-50 w-[23rem] -translate-x-1/2 pt-2.5">
              <div className="rounded-2xl border-2 border-[#e8713a] bg-white p-5 shadow-[0_18px_50px_rgba(15,40,60,0.22)] animate-[bp-fade_0.15s_ease-out]">{message}</div>
            </div>
          )}
        </div>, slot)}
      {/* Celular: una línea debajo de la barra; al tocarla se abre el mensaje */}
      <div data-plan-tip="" className="relative z-[26] px-3 pt-2.5 lg:hidden">
        <div className={`rounded-2xl border-2 border-[#e8713a] bg-[#fff4ec] ${tip ? "" : "bp-alert"}`}>
          <div className="flex items-center gap-2 py-1.5 pl-3 pr-1.5">
            <button type="button" onClick={() => setTip(!tip)} aria-expanded={tip} className="flex min-h-[2.5rem] min-w-0 flex-1 items-center gap-2 text-left text-[14.5px] font-semibold leading-tight text-[#a8430f]">
              {clock}<span className="min-w-0">{title}</span>
              <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 transition-transform ${tip ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 7.5 5 5 5-5" /></svg>
            </button>
            {canPay && !tip && <button type="button" onClick={choose} className="h-10 shrink-0 whitespace-nowrap rounded-xl bg-[#c9531c] px-4 text-[14px] font-semibold text-white">{t("payShort")}</button>}
          </div>
          {tip && <div className="px-4 pb-4">{message}</div>}
        </div>
      </div>

      {plans && picker && createPortal(<PlanPicker open onClose={() => setPlans(false)} data={picker} />, document.body)}

      {/* Siempre encima de cualquier otra ventana abierta */}
      {pop && createPortal(<div className="relative z-[250]">
      <FloatModal open={pop === "stop"} onClose={close} label={t("popTitle")}>
        <div className="p-6">
          <div className="flex items-start gap-3"><h2 className="min-w-0 flex-1 text-[20px] font-bold leading-snug text-[#0b1f3a]">{t("popTitle")}</h2><FloatClose onClick={close} label={t("close")} /></div>
          <p className="mt-2 text-[15px] leading-relaxed text-[#3f4f63]">{t(canPay ? "popText" : "popTeam")}</p>
          {canPay && <p className="mt-2 text-[14px] text-slate-600">{t("orPhone", { methods, phone })}</p>}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={close} className={light}>{t("close")}</button>
            {pay}
          </div>
        </div>
      </FloatModal>

      <FloatModal open={pop === "download"} onClose={close} label={t("dlTitle")} width={560}>
        <div className="overflow-y-auto p-6">
          <div className="flex items-start gap-3"><h2 className="min-w-0 flex-1 text-[20px] font-bold leading-snug text-[#0b1f3a]">{t("dlTitle")}</h2><FloatClose onClick={close} label={t("close")} /></div>
          <p className="mt-2 text-[15px] text-[#3f4f63]">{t("dlText")}</p>
          <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-[14.5px] text-[#0b1f3a] sm:grid-cols-2">{t("dlList").split("|").map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0f766e]" />{x}</li>)}</ul>
          <p className="mt-4 text-[14px] text-slate-600">{t("dlNote")}</p>
          <div className="mt-5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end">
            {msg && <p role={msg === "err" ? "alert" : "status"} className={`text-[14px] font-medium sm:flex-1 ${msg === "err" ? "text-red-600" : "text-[#0f766e]"}`}>{t(msg === "err" ? "dlErr" : "dlOk")}</p>}
            <button type="button" onClick={download} disabled={busy} className={`${dark} disabled:opacity-60`}>{busy ? t("dlWait") : t("dlBtn")}</button>
          </div>
        </div>
      </FloatModal>
      </div>, document.body)}
    </>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { PlanPickerButton } from "@/components/billing/PlanPicker";
import { FORM_EVENT } from "@/lib/form-window";
import { PLAN_ENDED, isCreateLink, isWriteCall } from "@/lib/plan-lock";

type Picker = React.ComponentProps<typeof PlanPickerButton>["data"];

// =====================================================================
// Paso N.2 · La prueba o el plan se acabó: todo se ve y se descarga, nada se agrega ni se cambia.
// - Aviso fijo arriba con "Elegir plan y pagar" y "Descargar mi información".
// - Si tocan crear, editar o guardar, sale una ventana que lo explica (la base de datos es la que de verdad lo impide).
// =====================================================================
export default function ReadOnlyGate({ date, trial, canPay, picker, phone, methods }: { date: string; trial: boolean; canPay: boolean; picker: Picker | null; phone: string; methods: string }) {
  const t = useTranslations("readOnly");
  const paying = (usePathname() ?? "").startsWith("/dashboard/billing"); // la pantalla de pagar se queda encendida
  const [pop, setPop] = useState<"" | "stop" | "download">("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<"" | "ok" | "err">("");
  const touched = useRef(0); // los guardados automáticos de fondo no abren la ventana
  const ended = useRef(0);
  const close = useCallback(() => setPop(""), []);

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
  return (
    <>
      {/* El sistema se ve apagado (gris) pero todo se puede tocar y leer. Encendidos: este aviso, la barra de arriba (Ayuda y campanita) y las ventanas */}
      {!paying && <div aria-hidden="true" className="bp-off pointer-events-none fixed inset-0 z-[25]" />}
      <div className="relative z-[26] px-3 pt-3 sm:px-6">
        <div role="status" className="flex flex-col gap-3 rounded-2xl border border-[#f3c9ad] bg-[#fff4ec] px-4 py-3.5 lg:flex-row lg:items-center lg:gap-6 lg:px-5">
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-bold text-[#0b1f3a]">{t(trial ? "trialTitle" : "planTitle")}</p>
            <p className="mt-0.5 text-[14.5px] leading-snug text-[#3f4f63]">{t(canPay ? "text" : "teamText", { date })}</p>
          </div>
          {canPay && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => { setMsg(""); setPop("download"); }} className={light}>{t("download")}</button>
              {pay}
            </div>
          )}
        </div>
      </div>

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

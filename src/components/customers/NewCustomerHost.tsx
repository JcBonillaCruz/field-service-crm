"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import CustomerForm from "@/components/customers/CustomerForm";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { WinHead } from "@/components/ui/WindowKit";
import { askConfirm } from "@/lib/confirm";

// =====================================================================
// 2 ene 2027 · Nuevo cliente en computadora: SIEMPRE ventana flotante encima de donde estabas.
// Toma los clics a /dashboard/customers/new desde cualquier pantalla; si alguien abre esa dirección directo,
// pone la lista de clientes atrás y abre la ventana. En celular sigue siendo pantalla completa.
// =====================================================================
const PATH = "/dashboard/customers/new";
// Más alta que las otras ventanas: que se vean completas las pestañas (Otros datos, Dirección, Lugares de trabajo, Notas)
const BOX = "flex h-[min(97dvh,78rem)] w-full max-w-[74rem] flex-col overflow-hidden rounded-[20px] bg-white shadow-[0_30px_80px_rgba(11,31,58,0.35)] animate-[bp-pop-in_0.18s_ease-out]";
const wide = () => window.matchMedia("(min-width: 1024px)").matches;

export default function NewCustomerHost({ companyId }: { companyId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("formWin");
  const tp = useTranslations("custPages");
  const [open, setOpen] = useState(false);
  const dirty = useRef(false);
  const show = useCallback(() => { dirty.current = false; setOpen(true); }, []);
  const close = useCallback(() => { dirty.current = false; setOpen(false); }, []);
  // X, Cancelar o Esc: si ya escribió algo, primero pregunta
  const leave = useCallback(async () => {
    if (dirty.current && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), cancelLabel: t("stay") }))) return;
    close();
  }, [close, t]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !wide()) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self")) return;
      const u = new URL(a.href, window.location.origin);
      if (u.origin !== window.location.origin || u.pathname.replace(/\/$/, "") !== PATH) return;
      e.preventDefault(); // sin detener el clic: el menú de donde salió se cierra solo
      show();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [show]);
  useEffect(() => {
    if (pathname !== PATH || !wide()) return;
    show();
    router.replace("/dashboard/customers");
  }, [pathname, router, show]);

  if (!open) return null;
  return (
    <PopLayer onClose={leave} label={tp("newTitle")} z={96} className="items-stretch justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:px-4">
      <div onInput={() => { dirty.current = true; }} className={BOX}>
        <WinHead title={tp("newTitle")} onClose={leave} />
        <CustomerForm companyId={companyId} modal={{ onClose: leave, onSaved: close }} />
      </div>
    </PopLayer>
  );
}

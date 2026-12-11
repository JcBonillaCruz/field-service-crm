"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import AdminIcon from "@/components/admin/AdminIcon";
import { ADMIN_SEEN_COOKIE } from "@/lib/supabase/admin-cookie";

export default function AdminSignOut({ label, compact = false }: { label: string; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function out() {
    setBusy(true);
    // Paso 10.5c: cierra solo la sesión del panel (y en este navegador); la cuenta de trabajo sigue abierta
    await createClient({ admin: true }).auth.signOut({ scope: "local" }).catch(() => null);
    document.cookie = `${ADMIN_SEEN_COOKIE}=; path=/; max-age=0`; // Paso S.1
    window.location.assign("/"); // Paso S.1: al cerrar el panel se va a la app normal (app.brightproapp.com), no se queda en el panel
  }
  return compact ? (
    <button type="button" onClick={out} disabled={busy} aria-label={label} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"><AdminIcon name="logout" size={19} /></button>
  ) : (
    <button type="button" onClick={out} disabled={busy} className="flex w-full items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-[14.5px] font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600">
      <AdminIcon name="logout" size={19} />{label}
    </button>
  );
}

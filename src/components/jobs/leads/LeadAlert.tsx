"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { LEAD_SELECT, Lead } from "@/lib/booking";
import { playBeep } from "@/lib/beep";
import LeadPanel, { snoozeLead, snoozedUntil } from "@/components/jobs/leads/LeadKit";

// =====================================================================
// Paso 9.3 · "Te cayó un nuevo lead": ventana flotante (no un aviso que se va solo).
// Sale al entrar a la app y en vivo cuando llega uno nuevo, mientras haya leads en "Nuevo".
// Cerrar la ventana la esconde 10 minutos; "Recordar luego", 30 minutos (en este aparato).
// =====================================================================
export default function LeadAlert({ companyId }: { companyId: string }) {
  const path = usePathname() || "";
  const [list, setList] = useState<Lead[]>([]);
  const [idx, setIdx] = useState(0);
  const known = useRef<Set<string> | null>(null);
  const [, force] = useState(0);

  const load = useCallback(async () => {
    const sb = createClient();
    const { data, error } = await sb.from("leads").select(LEAD_SELECT).eq("company_id", companyId).eq("status", "new").order("created_at", { ascending: false }).limit(20);
    if (error) return;
    const rows = (data ?? []) as Lead[];
    // Sonido solo cuando llega uno que no estaba (no al entrar)
    if (known.current && rows.some((r) => !known.current!.has(r.id))) playBeep(true);
    known.current = new Set(rows.map((r) => r.id));
    setList(rows);
  }, [companyId]);

  useEffect(() => {
    load();
    const sb = createClient();
    let t: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(t); t = setTimeout(load, 400); };
    const ch = sb.channel(`leads-${companyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `company_id=eq.${companyId}` }, again)
      .subscribe();
    const iv = setInterval(() => { load(); force((n) => n + 1); }, 60000); // respaldo y para que vuelva después de "recordar luego"
    const onShow = () => { if (document.visibilityState === "visible") again(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearTimeout(t); clearInterval(iv); sb.removeChannel(ch); document.removeEventListener("visibilitychange", onShow); };
  }, [companyId, load]);

  // En la bandeja de Leads y mientras se convierte (nuevo trabajo / cotización) no estorba
  if (path.startsWith("/dashboard/jobs/leads") || path.startsWith("/dashboard/jobs/new") || path.startsWith("/dashboard/quotes/new")) return null;
  const now = Date.now();
  const snz = snoozedUntil();
  const shown = list.filter((l) => !(snz[l.id] > now));
  if (!shown.length) return null;
  const lead = shown[Math.min(idx, shown.length - 1)];
  return (
    <LeadPanel lead={lead} alert more={shown.length - 1}
      onNext={() => setIdx((i) => (i + 1) % shown.length)}
      onClose={() => { if (!(snoozedUntil()[lead.id] > Date.now())) snoozeLead(lead.id, 10); setIdx(0); force((n) => n + 1); }}
      onChanged={(l) => setList((ls) => (l.status === "new" ? ls.map((x) => (x.id === l.id ? l : x)) : ls.filter((x) => x.id !== l.id)))} />
  );
}

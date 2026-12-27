"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// =====================================================================
// Paso G.1 · Lo que se va escribiendo se guarda solo (cotizaciones y facturas, nuevas o editando).
//  · 1.2 s después del último cambio va a la base (form_drafts); al apagar la pantalla o salir, en ese momento.
//  · Antes de mandarlo queda en el aparato: si no hay señal, se recupera al volver a abrir.
//  · NO crea el documento: no gasta número ni cupones. Al guardar de verdad, se borra.
// =====================================================================
export type DraftKind = "quote" | "invoice" | "staged";
export type FormDraft = { id: string; at: string; kind: DraftKind; doc_id: string | null; title: string; total: number; data: Record<string, unknown> };
export type DraftRow = { id: string; kind: DraftKind; title: string | null; total: number; updated_at: string; user_name: string | null };
const PRE = "bp-draft";
const slot = (company: string, kind: DraftKind, doc: string | null) => `${PRE}:${company}:${kind}:${doc ?? "new"}`;
const read = (k: string): FormDraft | null => { try { const d = JSON.parse(localStorage.getItem(k) ?? "null"); return d?.id && d?.data ? (d as FormDraft) : null; } catch { return null; } };
const put = (k: string, d: FormDraft) => { try { localStorage.setItem(k, JSON.stringify(d)); } catch { /* sin espacio */ } };
const drop = (k: string, id: string) => { try { if (read(k)?.id === id) localStorage.removeItem(k); } catch { /* */ } };
// Lo que se quedó en el aparato porque no hubo señal
export const localDraft = (company: string, kind: DraftKind, doc: string | null) => read(slot(company, kind, doc));
const send = (company: string, d: FormDraft) => createClient().from("form_drafts")
  .upsert({ id: d.id, company_id: company, kind: d.kind, doc_id: d.doc_id, title: d.title.slice(0, 200), total: d.total, data: d.data }, { onConflict: "id" });
export async function sendLocalDrafts(company: string): Promise<boolean> {
  let any = false;
  try {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith(`${PRE}:${company}:`))) {
      const d = read(k);
      if (d && !(await send(company, d)).error) { drop(k, d.id); any = true; }
    }
  } catch { /* */ }
  return any;
}
export async function deleteDraft(id: string) { return !(await createClient().from("form_drafts").delete().eq("id", id)).error; }

export function useFormDraft(o: { companyId: string; kind: DraftKind; docId: string | null; startId?: string | null; title: string; total: number; data: Record<string, unknown>; worth: boolean }) {
  const [id] = useState(() => o.startId ?? crypto.randomUUID());
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const live = useRef(o); live.current = o;
  const body = JSON.stringify(o.data);
  const now = useRef(body); now.current = body;
  const s = useRef({ first: null as string | null, last: "", done: false, busy: Promise.resolve() });
  const push = useCallback(() => {
    const c = live.current, st = s.current, b = now.current;
    // Solo cuenta lo que cambió la persona, no lo que se llena solo al abrir
    if (st.done || !c.worth || st.first === null || b === st.first || b === st.last) return;
    st.last = b;
    const k = slot(c.companyId, c.kind, c.docId), d: FormDraft = { id, at: new Date().toISOString(), kind: c.kind, doc_id: c.docId, title: c.title, total: Number.isFinite(c.total) ? c.total : 0, data: c.data };
    put(k, d);
    st.busy = st.busy.then(async () => {
      if (st.done) return;
      const { error } = await send(c.companyId, d);
      if (error) { if (st.last === b) st.last = ""; return; }
      if (st.last === b) drop(k, id);
      setSavedAt(new Date());
    }).catch(() => { if (st.last === b) st.last = ""; });
    // Si se recarga la página, se abre este mismo borrador
    if (!c.docId) {
      const u = new URL(window.location.href);
      if (u.searchParams.get("draft") !== id && u.pathname.endsWith("/new")) { u.search = `?draft=${id}`; window.history.replaceState(window.history.state, "", u.pathname + u.search); }
    }
  }, [id]);
  useEffect(() => {
    const touch = () => { if (s.current.first === null) s.current.first = now.current; };
    const hide = () => { if (document.visibilityState === "hidden") push(); };
    window.addEventListener("pointerdown", touch, true); window.addEventListener("keydown", touch, true);
    document.addEventListener("visibilitychange", hide); window.addEventListener("pagehide", push); window.addEventListener("online", push);
    return () => {
      window.removeEventListener("pointerdown", touch, true); window.removeEventListener("keydown", touch, true);
      document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", push); window.removeEventListener("online", push);
      push();
    };
  }, [push]);
  useEffect(() => { const t = setTimeout(push, 1200); return () => clearTimeout(t); }, [body, push]);
  // Ya se guardó de verdad (o se descartó): el borrador se va
  const clear = useCallback(async () => {
    const c = live.current;
    s.current.done = true; drop(slot(c.companyId, c.kind, c.docId), id);
    await s.current.busy; await deleteDraft(id);
  }, [id]);
  return { savedAt, clear };
}

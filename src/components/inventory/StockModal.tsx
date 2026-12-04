"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/sales/SalesBits";
import SelectMenu from "@/components/ui/SelectMenu";
import { createClient } from "@/lib/supabase/client";
import { ADD_REASONS, InvLocation, InvStock, REMOVE_REASONS, invError, pingAlerts, qtyFmt } from "@/lib/inventory";
import { useTranslations } from "next-intl";
import { useInvTx } from "@/i18n/useInvTx";

// =====================================================================
// Paso 6.21 · Ventana emergente de stock: agregar, quitar o poner el conteo exacto de UN producto.
// Se abre desde la ficha (botón grande), desde Editar (junto a "On hand") y al escanear un código conocido.
// Todo queda firmado como movimiento en el historial (nunca se escribe la cantidad "a mano" sin rastro).
// =====================================================================
export type StockModalItem = {
  id: string; name: string; sku: string | null; unit: string | null; image_url?: string | null;
  cost_price?: number | null; purchase_unit?: string | null; units_per_purchase?: number | null;
};
type Mode = "add" | "remove" | "set";
const BACK = "__back"; // "Regresar al almacén" (la van no lo trae: vuelve a la bodega, no se pierde)

export default function StockModal({ open, onClose, companyId, item, photo, locations, rows, onDone, onScanAgain, initialMode = "add", initialLocation, returnTo }: {
  open: boolean; onClose: () => void; companyId: string; item: StockModalItem; photo?: string | null;
  locations: InvLocation[]; rows: InvStock[]; onDone: (msg: string, ok: boolean) => void;
  onScanAgain?: () => void; initialMode?: Mode; initialLocation?: string;
  returnTo?: InvLocation; // almacén al que regresa lo que la van no trae (si no viene en la lista)
}) {
  const t = useTranslations("invStock");
  const tc = useTranslations("common");
  const ix = useInvTx();
  const def = locations.find((l) => l.is_default) ?? locations[0];
  const qtyAt = (id: string) => Number(rows.find((r) => r.location_id === id)?.qty ?? 0);
  const minAt = (id: string) => Number(rows.find((r) => r.location_id === id)?.min_qty ?? 0);
  const per = Number(item.units_per_purchase ?? 1) || 1;

  const [mode, setMode] = useState<Mode>(initialMode);
  const [loc, setLoc] = useState(def?.id ?? "");
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState(ADD_REASONS[0]);
  const [byBox, setByBox] = useState(false);
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Cada vez que se abre: empieza limpio, en la ubicación pedida (o la bodega principal)
  useEffect(() => {
    if (!open) return;
    const start = initialLocation && locations.some((l) => l.id === initialLocation) ? initialLocation : def?.id ?? "";
    setMode(initialMode); setLoc(start); setByBox(false); setCost(""); setNote(""); setErr("");
    setReason(initialMode === "remove" ? REMOVE_REASONS[0] : ADD_REASONS[0]);
    setQty(initialMode === "set" ? String(qtyAt(start)) : "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item.id]);

  const total = rows.reduce((s, r) => s + Number(r.qty), 0);
  const n = Number(qty);
  const current = qtyAt(loc);
  const units = mode === "add" && byBox ? n * per : n;
  const after = mode === "add" ? current + (units || 0) : mode === "remove" ? current - (n || 0) : (qty.trim() === "" ? current : n);
  const diff = after - current;
  const unit = item.unit || t("units");
  // Paso 6.21b: en una van, quitar o corregir pide una nota (queda para la oficina en el Historial)
  const locObj = locations.find((l) => l.id === loc);
  const isVan = locObj?.kind === "van";
  const noteRequired = isVan && (mode === "remove" || (mode === "set" && diff !== 0));
  const backWh = isVan ? returnTo ?? (def && def.kind !== "van" ? def : locations.find((l) => l.kind !== "van")) : undefined;
  const reasonsList = mode === "remove" ? [...(backWh ? [BACK] : []), ...REMOVE_REASONS] : ADD_REASONS;

  function switchMode(m: Mode) {
    setMode(m); setErr("");
    setReason(m === "remove" ? REMOVE_REASONS[0] : ADD_REASONS[0]);
    setQty(m === "set" ? String(current) : "1");
  }
  function pickLoc(id: string) {
    setLoc(id); if (mode === "set") setQty(String(qtyAt(id))); setErr("");
    if (mode === "remove" && reason === BACK && locations.find((l) => l.id === id)?.kind !== "van") setReason(REMOVE_REASONS[0]);
  }
  const step = (d: number) => setQty(String(Math.max(mode === "set" ? 0 : 1, (Number.isNaN(n) ? 0 : n) + d)));

  async function apply() {
    if (!loc) return setErr(t("eLoc"));
    if (Number.isNaN(n) || n < 0 || (mode !== "set" && n <= 0)) return setErr(t("eQty"));
    if (mode === "remove" && n > current) return setErr(t("eOnly", { n: qtyFmt(current) }));
    if (mode === "set" && diff === 0) return setErr(t("eSame"));
    if (noteRequired && !note.trim()) return setErr(t("eNote"));
    setBusy(true); setErr("");
    const sb = createClient();
    let error: { message?: string } | null = null;
    const txt = note.trim();
    // Guarda la nota en el movimiento; si la base aún no acepta nota, la pega al motivo (igual queda en el Historial)
    const move = async (p: { p_kind: string; p_qty: number; p_from: string | null; p_to: string | null; p_reason: string }) => {
      const base = { p_company: companyId, p_item: item.id, ...p };
      if (!txt) return (await sb.rpc("inv_move", base)).error;
      const first = await sb.rpc("inv_move", { ...base, p_note: txt });
      if (!first.error || !/p_note|function|schema cache/i.test(first.error.message ?? "")) return first.error;
      return (await sb.rpc("inv_move", { ...base, p_reason: `${p.p_reason} · ${txt}` })).error;
    };
    if (mode === "add") {
      const unitCost = cost.trim() ? Number(cost) / (byBox ? per : 1) : null;
      if (reason === "Received purchase") {
        ({ error } = await sb.rpc("inv_receive", { p_company: companyId, p_item: item.id, p_location: loc, p_qty: units, p_unit_cost: unitCost, p_note: [byBox ? `${n} ${item.purchase_unit || "box"} × ${per}` : "", txt].filter(Boolean).join(" · ") || null }));
        // Sin el SQL de costo promedio: entra igual, sin costo
        if (error && /inv_receive/.test(error.message ?? "")) {
          error = await move({ p_kind: "receive", p_qty: units, p_from: null, p_to: loc, p_reason: reason });
        }
      } else {
        error = await move({ p_kind: "adjust", p_qty: units, p_from: null, p_to: loc, p_reason: reason });
      }
    } else if (mode === "remove") {
      if (reason === BACK && backWh) {
        // La van no lo tenía: regresa al almacén como traspaso (con la nota)
        ({ error } = await sb.rpc("inv_transfer_batch", { p_company: companyId, p_from: loc, p_to: backWh.id, p_note: txt || null, p_lines: [{ item: item.id, qty: n }] }));
      } else {
        error = await move({ p_kind: reason === "Used on a job" ? "use" : "adjust", p_qty: n, p_from: loc, p_to: null, p_reason: reason });
      }
    } else {
      // Conteo exacto: entra o sale solo la diferencia, firmada como "Correction"
      error = await move(diff > 0
        ? { p_kind: "adjust", p_qty: diff, p_from: null, p_to: loc, p_reason: "Correction" }
        : { p_kind: "adjust", p_qty: -diff, p_from: loc, p_to: null, p_reason: "Correction" });
    }
    setBusy(false);
    if (error) return setErr(ix.err(invError(error)));
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(40);
    pingAlerts();
    onDone(t("done", { name: item.name, n: qtyFmt(after), unit }), true);
    onClose();
  }

  const modes: { m: Mode; label: string; tone: string }[] = [
    { m: "add", label: t("add"), tone: "text-[#0f766e]" },
    { m: "remove", label: t("remove"), tone: "text-[#be123c]" },
    { m: "set", label: t("set"), tone: "text-[#1d4ed8]" },
  ];
  const btnTone = mode === "remove" ? "bg-[#be123c] hover:bg-[#9f1239]" : mode === "set" ? "bg-[#1d4ed8] hover:bg-[#1e40af]" : "bg-[#0f766e] hover:bg-[#0c5f59]";
  const btnLabel = mode === "add" ? t("addN", { n: units > 0 ? qtyFmt(units) : "" }) : mode === "remove" ? t("removeN", { n: n > 0 ? qtyFmt(n) : "" }) : t("saveCount");

  return (
    <Modal open={open} onClose={onClose} title={t("title")} width="max-w-[34rem]"
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {onScanAgain && (
            <button type="button" onClick={onScanAgain}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14.5px] font-medium text-[#0f766e] transition-colors hover:border-[#14a39a] hover:bg-[#e9f7f4]">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 8v8M10 8v8M13 8v8M16.5 8v8" /></svg>
              {t("scanOther")}
            </button>
          )}
          <button type="button" disabled={busy} onClick={apply}
            className={`ml-auto min-w-[9rem] whitespace-nowrap rounded-lg px-5 py-2.5 text-[15px] font-semibold text-white transition-all duration-150 active:scale-[0.98] disabled:opacity-60 ${btnTone}`}>
            {busy ? tc("saving") : btnLabel}
          </button>
        </div>
      }>
      <div className="space-y-4">
        {/* Producto: foto, nombre y total */}
        <div className="flex items-center gap-3.5">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-[#f4f7fa] to-[#e9f7f4]">
            {photo || item.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={(photo || item.image_url) as string} alt="" className="h-full w-full object-cover" />
            ) : <svg viewBox="0 0 24 24" className="h-7 w-7 text-[#9fc9c0]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" /></svg>}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16.5px] font-semibold text-[#0b1f3a]">{item.name}</p>
            {item.sku && <p className="truncate font-mono text-[12.5px] text-slate-400">{item.sku}</p>}
            <p className="mt-0.5 text-[13.5px] text-slate-500">{t.rich("total", { n: qtyFmt(total), unit, b: (c) => <b className="tabular-nums text-[#0b1f3a]">{c}</b> })}</p>
          </div>
        </div>

        {/* Agregar / Quitar / Conteo exacto */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {modes.map(({ m, label, tone }) => (
            <button key={m} type="button" onClick={() => switchMode(m)}
              className={`whitespace-nowrap rounded-lg py-2 text-[14px] font-medium transition-all duration-150 ${mode === m ? `bg-white shadow-sm ${tone}` : "text-slate-500 hover:text-slate-700"}`}>
              {label}
            </button>
          ))}
        </div>

        {/* Dónde: cada ubicación con su cantidad (toca una para elegirla) */}
        <div>
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400">{t("where")}</p>
          {locations.length > 4 ? (
            <SelectMenu ariaLabel={t("where")} value={loc} onChange={pickLoc}
              options={locations.map((l) => ({ value: l.id, label: `${l.name} · ${qtyFmt(qtyAt(l.id))}` }))} />
          ) : (
            <ul className="space-y-1.5">
              {locations.map((l) => {
                const q = qtyAt(l.id), m = minAt(l.id), on = l.id === loc;
                return (
                  <li key={l.id}>
                    <button type="button" onClick={() => pickLoc(l.id)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all duration-150 ${on ? "border-[#14a39a] bg-[#f3fbf8] ring-2 ring-[#14a39a]/15" : "border-slate-200 bg-white hover:border-[#99e0d2]"}`}>
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${l.kind === "van" ? "bg-[#fff4ec] text-[#ea580c]" : "bg-[#e9f7f4] text-[#0f766e]"}`}>
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d={l.kind === "van" ? "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z" : "M3 10.5 12 4l9 6.5V20H3zM8 20v-6h8v6M8 17h8"} />
                        </svg>
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-slate-800">{l.name}</span>
                      <span className={`shrink-0 text-[15px] font-semibold tabular-nums ${q <= 0 ? "text-[#be123c]" : m > 0 && q <= m ? "text-[#b45309]" : "text-[#0b1f3a]"}`}>
                        {qtyFmt(q)}
                        {on && diff !== 0 && !Number.isNaN(after) && (
                          <span className={diff > 0 ? "text-[#0f766e]" : "text-[#be123c]"}> → {qtyFmt(after)}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Cantidad grande con − y + */}
        <div>
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400">{mode === "set" ? t("countIs") : t("howMany")}</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => step(-1)} aria-label="−"
              className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 text-2xl text-slate-600 transition-all duration-150 hover:border-[#fda4af] hover:bg-[#fff1f2] hover:text-[#be123c] active:scale-90">−</button>
            <input value={qty} inputMode="decimal" aria-label={t("howMany")} onFocus={(e) => e.target.select()}
              onChange={(e) => { setQty(e.target.value.replace(/[^0-9.]/g, "")); setErr(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") apply(); }}
              className="h-14 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 text-center text-[21px] font-semibold tabular-nums text-[#0b1f3a] focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />
            <button type="button" onClick={() => step(1)} aria-label="+"
              className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 text-2xl text-slate-600 transition-all duration-150 hover:border-[#99e0d2] hover:bg-[#e9f7f4] hover:text-[#0f766e] active:scale-90">+</button>
          </div>
          {mode === "set" && <p className="mt-1.5 text-[13px] text-slate-500">{t("setHint")}</p>}
        </div>

        {/* Por pieza o por caja (solo al agregar, si se compra por caja) */}
        {mode === "add" && per > 1 && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {[false, true].map((b) => (
              <button key={String(b)} type="button" onClick={() => setByBox(b)}
                className={`whitespace-nowrap rounded-lg py-2 text-[14px] font-medium transition-all ${byBox === b ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500"}`}>
                {b ? t("boxOf", { pu: item.purchase_unit || t("box"), n: qtyFmt(per) }) : t("each", { unit })}
              </button>
            ))}
          </div>
        )}

        {mode !== "set" && (
          <SelectMenu ariaLabel={t("reason")} value={reason} onChange={setReason} options={reasonsList.map((r) => ({ value: r, label: r === BACK ? t("backTo", { x: backWh?.name ?? "" }) : ix.reason(r) }))} />
        )}

        {mode === "add" && reason === "Received purchase" && (
          <label className="flex items-center gap-3 text-[14px] text-slate-600">
            <span className="shrink-0">{t("costPer", { x: byBox ? (item.purchase_unit || t("box")).toLowerCase() : unit })} <span className="text-slate-400">{t("optional")}</span></span>
            <span className="flex min-w-0 flex-1 items-center rounded-lg border border-slate-200 bg-slate-50 focus-within:border-[#0f766e] focus-within:bg-white">
              <span className="pl-3 text-slate-400">$</span>
              <input value={cost} inputMode="decimal" onChange={(e) => setCost(e.target.value.replace(/[^0-9.]/g, ""))}
                placeholder={item.cost_price ? String(Number(item.cost_price) * (byBox ? per : 1)) : "0.00"}
                className="h-10 min-w-0 flex-1 bg-transparent px-2 text-[15px] tabular-nums focus:outline-none" />
            </span>
          </label>
        )}

        {/* Nota: obligatoria al quitar o corregir en una van; opcional en lo demás */}
        <div>
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400">
            {t("note")} {noteRequired ? <span className="text-[#be123c]">*</span> : <span className="font-normal normal-case tracking-normal text-slate-400">{t("optional")}</span>}
          </p>
          <textarea rows={2} value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }}
            placeholder={noteRequired ? t("notePhVan") : t("notePh")}
            className={`w-full resize-none rounded-lg border bg-slate-50 px-3 py-2 text-[14.5px] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 ${noteRequired && !note.trim() ? "border-[#fbcfd6] focus:border-[#be123c]" : "border-slate-200 focus:border-[#0f766e]"}`} />
          {noteRequired && <p className="mt-1 text-[12.5px] text-slate-500">{t("noteWhy")}</p>}
        </div>

        {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13.5px] text-red-700">{err}</p>}
      </div>
    </Modal>
  );
}

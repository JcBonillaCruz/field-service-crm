"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";
import {
  Incident, Supply, SupplyCrew, SupplyDay, SupplyKind, SupplyMove, lineSum, qtyFmt, supplyError, usd,
} from "@/lib/crew-supplies";
import { Btn, CheckCircles, KindChip, Modal, QtyInput, fld } from "./SupplyBits";

type Done = (msg: string) => void;
type Fail = (msg: string) => void;
const num = (v: string) => Number(v) || 0;

function useErr() {
  const t = useTranslations("supplies");
  return (e: unknown) => {
    const { key, hint } = supplyError(e as { message?: string; code?: string; hint?: string });
    return t(`e.${key}`, { hint });
  };
}

// ---------------------------------------------------------------------
// Mañana: entregar al equipo de trabajo
// ---------------------------------------------------------------------
export function HandoutModal({ crew, day, existing, supplies, onClose, onDone, onFail }: {
  crew: SupplyCrew; day: string; existing: SupplyDay | null; supplies: Supply[]; onClose: () => void; onDone: Done; onFail: Fail;
}) {
  const t = useTranslations("supplies");
  const err = useErr();
  const active = supplies.filter((s) => s.is_active || existing?.lines.some((l) => l.supply_id === s.id));
  const start = useMemo(() => {
    const m: Record<string, string> = {};
    if (existing) existing.lines.forEach((l) => { m[l.supply_id] = qtyFmt(l.qty_out); });
    else crew.supply_kit.forEach((k) => { m[k.supply_id] = qtyFmt(k.qty); });
    return m;
  }, [existing, crew]);
  const [qty, setQty] = useState<Record<string, string>>(start);
  const [note, setNote] = useState(existing?.out_note ?? "");
  const [busy, setBusy] = useState(false);
  const already = (id: string) => existing?.lines.find((l) => l.supply_id === id)?.qty_out ?? 0;
  const over = active.filter((s) => num(qty[s.id] ?? "") - already(s.id) > s.on_hand);
  const total = active.reduce((a, s) => a + num(qty[s.id] ?? ""), 0);

  async function save() {
    setBusy(true);
    const lines = active.map((s) => ({ supply_id: s.id, qty: num(qty[s.id] ?? "") })).filter((l) => l.qty > 0 || already(l.supply_id) > 0);
    const { error } = await createClient().rpc("supply_handout", { p_crew: crew.id, p_day: day, p_lines: lines, p_note: note });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(existing ? t("handoutFixed") : t("handedOut", { crew: crew.name }));
  }

  return (
    <Modal title={existing ? t("fixHandoutTitle", { crew: crew.name }) : t("handoutTitle", { crew: crew.name })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || over.length > 0 || (!existing && total <= 0)}>{busy ? t("saving") : existing ? t("saveFix") : t("handOut")}</Btn></>}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-slate-500">{t("handoutHint")}</p>
        {crew.supply_kit.length > 0 && (
          <button type="button" onClick={() => setQty(Object.fromEntries(crew.supply_kit.map((k) => [k.supply_id, qtyFmt(k.qty)])))}
            className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("useKit")}</button>
        )}
      </div>
      {active.length === 0 ? <p className="rounded-lg bg-slate-50 px-3 py-3 text-[13.5px] text-slate-500">{t("noSuppliesYet")}</p> : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {active.map((s) => {
            const avail = s.on_hand + already(s.id);
            const bad = over.includes(s);
            return (
              <div key={s.id} className="grid grid-cols-[1fr_8.5rem] items-center gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2"><span className="truncate text-[14.5px] font-medium text-[#0b1f3a]">{s.name}</span><KindChip kind={s.kind} /></div>
                  <p className={`text-[12.5px] ${bad ? "font-semibold text-red-600" : "text-slate-500"}`}>{t("inStock", { n: qtyFmt(avail) })}{s.unit ? ` ${s.unit}` : ""}</p>
                </div>
                <QtyInput value={qty[s.id] ?? ""} onChange={(v) => setQty({ ...qty, [s.id]: v })} label={s.name} />
              </div>
            );
          })}
        </div>
      )}
      <label className="mt-4 block">
        <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("note")}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePh")} className={fld} />
      </label>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Tarde: recibir. Cada renglón tiene que sumar lo que salió.
// ---------------------------------------------------------------------
type RetRow = { back: string; laundry: string; used: string; damaged: string; missing: string; note: string; person: string };
export function ReturnModal({ crew, day, supplies, onClose, onDone, onFail, lead = false }: {
  crew: SupplyCrew; day: SupplyDay; supplies: Supply[]; onClose: () => void; onDone: Done; onFail: Fail;
  lead?: boolean; // Paso 7.6f: la encargada no "recibe": ella entrega a la oficina
}) {
  const t = useTranslations("supplies");
  const err = useErr();
  const byId = useMemo(() => new Map(supplies.map((s) => [s.id, s])), [supplies]);
  const [rows, setRows] = useState<Record<string, RetRow>>(() => Object.fromEntries(day.lines.map((l) => {
    const k = byId.get(l.supply_id)?.kind ?? "tool";
    const out = qtyFmt(l.qty_out);
    return [l.id, { back: k === "cloth" ? "0" : out, laundry: k === "cloth" ? out : "0", used: "0", damaged: "0", missing: "0", note: "", person: "" }];
  })));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (id: string, p: Partial<RetRow>) => setRows({ ...rows, [id]: { ...rows[id], ...p } });
  const sumOf = (r: RetRow) => lineSum({ back: num(r.back), laundry: num(r.laundry), used: num(r.used), damaged: num(r.damaged), missing: num(r.missing) });
  const okAll = day.lines.every((l) => Math.abs(sumOf(rows[l.id]) - l.qty_out) < 0.001);
  const people = [{ value: "", label: t("wholeCrew") }, ...crew.members.map((m) => ({ value: m.key, label: m.name }))];

  async function save() {
    setBusy(true);
    const lines = day.lines.map((l) => {
      const r = rows[l.id];
      const who = crew.members.find((m) => m.key === r.person);
      return { line_id: l.id, back: num(r.back), laundry: num(r.laundry), used: num(r.used), damaged: num(r.damaged), missing: num(r.missing), note: r.note, person_key: who?.key ?? "", person_name: who?.name ?? "" };
    });
    const { error } = await createClient().rpc("supply_return", { p_day: day.id, p_lines: lines, p_note: note });
    setBusy(false);
    if (error) return onFail(err(error));
    const bad = lines.some((l) => l.damaged > 0 || l.missing > 0);
    onDone(lead ? (bad ? t("leadDeliveredIssues") : t("leadDelivered")) : bad ? t("receivedWithIssues") : t("received", { crew: crew.name }));
  }

  return (
    <Modal wide title={lead ? t("leadReturnTitle") : t("returnTitle", { crew: crew.name })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || !okAll}>{busy ? t("saving") : lead ? t("deliver") : t("receive")}</Btn></>}>
      <p className="mb-3 text-[13px] text-slate-500">{t("returnHint")}</p>
      <div className="space-y-2.5">
        {day.lines.map((l) => {
          const s = byId.get(l.supply_id);
          const kind: SupplyKind = s?.kind ?? "tool";
          const r = rows[l.id];
          const left = l.qty_out - sumOf(r);
          const issue = num(r.damaged) + num(r.missing) > 0;
          const cols: { k: keyof RetRow; label: string }[] = [
            { k: "back", label: t("col.back") },
            ...(kind === "cloth" ? [{ k: "laundry" as const, label: t("col.laundry") }] : []),
            ...(kind === "consumable" ? [{ k: "used" as const, label: t("col.used") }] : []),
            { k: "damaged", label: t("col.damaged") },
            { k: "missing", label: t("col.missing") },
          ];
          return (
            <div key={l.id} className={`rounded-xl border bg-white p-3 ${Math.abs(left) < 0.001 ? "border-slate-200" : "border-amber-300"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 truncate text-[14.5px] font-semibold text-[#0b1f3a]">{s?.name ?? "—"}</span>
                <KindChip kind={kind} />
                <span className="text-[12.5px] text-slate-500">{t("wentOut", { n: qtyFmt(l.qty_out) })}</span>
                <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${Math.abs(left) < 0.001 ? "bg-[#e7f8ee] text-[#15803d]" : "bg-[#fff6e6] text-[#b45309]"}`}>
                  {Math.abs(left) < 0.001 ? t("matches") : left > 0 ? t("leftToPlace", { n: qtyFmt(left) }) : t("tooMany", { n: qtyFmt(-left) })}
                </span>
              </div>
              <div className={`mt-2.5 grid gap-2 ${cols.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
                {cols.map((c) => (
                  <label key={c.k} className="block min-w-0">
                    <span className={`mb-1 block truncate text-[12px] font-semibold ${(c.k === "damaged" || c.k === "missing") && num(r[c.k]) > 0 ? "text-red-600" : "text-slate-500"}`}>{c.label}</span>
                    <QtyInput small value={r[c.k]} onChange={(v) => set(l.id, { [c.k]: v })} label={`${c.label} · ${s?.name ?? ""}`} />
                  </label>
                ))}
              </div>
              {issue && (
                <div className="mt-2.5 grid gap-2 rounded-lg bg-[#fff8f8] p-2.5 ring-1 ring-red-100 sm:grid-cols-[14rem_1fr]">
                  <div>
                    <span className="mb-1 block text-[12px] font-semibold text-slate-500">{t("who")}</span>
                    <SelectMenu value={r.person} options={people} onChange={(v) => set(l.id, { person: v })} ariaLabel={t("who")} />
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-semibold text-slate-500">{t("whatHappened")}</span>
                    <input value={r.note} onChange={(e) => set(l.id, { note: e.target.value })} placeholder={t("whatHappenedPh")} className={`${fld} bg-white`} />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <label className="mt-4 block">
        <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("note")}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} className={fld} />
      </label>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Nuevo / editar suministro
// ---------------------------------------------------------------------
export function SupplyModal({ companyId, supply, onClose, onDone, onFail }: { companyId: string; supply: Supply | null; onClose: () => void; onDone: Done; onFail: Fail }) {
  const t = useTranslations("supplies");
  const err = useErr();
  const [d, setD] = useState({
    name: supply?.name ?? "", kind: (supply?.kind ?? "cloth") as SupplyKind, unit: supply?.unit ?? "", cost: supply ? qtyFmt(supply.unit_cost) : "",
    min: supply ? qtyFmt(supply.min_qty) : "", initial: "", active: supply?.is_active ?? true,
  });
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!d.name.trim()) return onFail(t("e.NAME_REQUIRED"));
    setBusy(true);
    const { error } = await createClient().rpc("supply_save", {
      p_company: companyId, p_id: supply?.id ?? null, p_name: d.name, p_kind: d.kind, p_unit: d.unit, p_cost: num(d.cost), p_min: num(d.min), p_initial: num(d.initial), p_active: d.active,
    });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(t("supplySaved"));
  }
  const kinds: { value: SupplyKind; label: string; color: string }[] = [
    { value: "cloth", label: t("kind.cloth"), color: "#0e7490" }, { value: "tool", label: t("kind.tool"), color: "#4f46e5" }, { value: "consumable", label: t("kind.consumable"), color: "#b45309" },
  ];
  return (
    <Modal title={supply ? t("editSupply") : t("newSupply")} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || !d.name.trim()}>{busy ? t("saving") : t("save")}</Btn></>}>
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("name")}</span>
          <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder={t("namePh")} className={fld} autoFocus />
        </label>
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-slate-600">{t("kindLabel")}</span>
          <CheckCircles value={d.kind} options={kinds} onChange={(v) => setD({ ...d, kind: v })} />
          <p className="mt-1.5 text-[12.5px] text-slate-500">{t(`kindHint.${d.kind}`)}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("unit")}</span>
            <input value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} placeholder={t("unitPh")} className={fld} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("unitCost")}</span>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">$</span>
              <input value={d.cost} onChange={(e) => setD({ ...d, cost: e.target.value.replace(/[^\d.]/g, "") })} inputMode="decimal" placeholder="0.00" className={`${fld} pl-6`} />
            </div>
          </label>
          <label className="col-span-2 block sm:col-span-1">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("minQty")}</span>
            <QtyInput value={d.min} onChange={(v) => setD({ ...d, min: v })} label={t("minQty")} />
          </label>
        </div>
        <p className="-mt-2 text-[12.5px] text-slate-500">{t("costHint")}</p>
        {!supply && (
          <label className="block max-w-[14rem]">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("initialQty")}</span>
            <QtyInput value={d.initial} onChange={(v) => setD({ ...d, initial: v })} label={t("initialQty")} />
          </label>
        )}
        {supply && (
          <label className="flex items-center gap-2 text-[14px] text-[#0b1f3a]">
            <input type="checkbox" checked={!d.active} onChange={(e) => setD({ ...d, active: !e.target.checked })} className="h-4 w-4 accent-[#0f766e]" />
            {t("archive")}
          </label>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Cantidades: agregar / quitar · lavados · reportar daño
// ---------------------------------------------------------------------
export type StockAction = "add" | "remove" | "washed" | "report";
export function StockModal({ supply, action, crews, onClose, onDone, onFail }: {
  supply: Supply; action: StockAction; crews: SupplyCrew[]; onClose: () => void; onDone: Done; onFail: Fail;
}) {
  const t = useTranslations("supplies");
  const err = useErr();
  const [mode, setMode] = useState<StockAction>(action);
  const [qty, setQty] = useState(mode === "washed" ? qtyFmt(supply.in_laundry) : "");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<"damaged" | "missing">("damaged");
  const [crew, setCrew] = useState("");
  const [person, setPerson] = useState("");
  const [busy, setBusy] = useState(false);
  const max = mode === "washed" ? supply.in_laundry : mode === "add" ? undefined : supply.on_hand;
  const people = useMemo(() => {
    const list = crew ? crews.filter((c) => c.id === crew) : crews;
    const seen = new Map<string, string>();
    list.forEach((c) => c.members.forEach((m) => seen.set(m.key, m.name)));
    return [{ value: "", label: t("nobody") }, ...Array.from(seen, ([value, label]) => ({ value, label }))];
  }, [crew, crews, t]);

  async function save() {
    const q = num(qty);
    if (q <= 0) return onFail(t("e.BAD_QTY"));
    if (mode === "remove" && !reason.trim()) return onFail(t("e.REASON_REQUIRED"));
    setBusy(true);
    const sb = createClient();
    const who = people.find((p) => p.value === person && p.value);
    const { error } = mode === "washed" ? await sb.rpc("supply_laundry_done", { p_supply: supply.id, p_qty: q })
      : mode === "report" ? await sb.rpc("supply_report", { p_supply: supply.id, p_kind: kind, p_qty: q, p_crew: crew || null, p_note: reason, p_person_key: who?.value ?? "", p_person_name: who?.label ?? "" })
      : await sb.rpc("supply_adjust", { p_supply: supply.id, p_delta: mode === "add" ? q : -q, p_reason: reason });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(mode === "washed" ? t("washedDone") : mode === "report" ? t("reportedDone") : t("stockSaved"));
  }

  const modes: { value: StockAction; label: string; color: string; disabled?: boolean }[] = [
    { value: "add", label: t("act.add"), color: "#15803d" },
    { value: "remove", label: t("act.remove"), color: "#b45309" },
    ...(supply.kind === "cloth" ? [{ value: "washed" as const, label: t("act.washed"), color: "#0e7490", disabled: supply.in_laundry <= 0 }] : []),
    { value: "report", label: t("act.report"), color: "#be123c" },
  ];
  return (
    <Modal title={supply.name} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || num(qty) <= 0}>{busy ? t("saving") : t("save")}</Btn></>}>
      <div className="space-y-4">
        <CheckCircles value={mode} options={modes} onChange={(v) => { setMode(v); setQty(v === "washed" ? qtyFmt(supply.in_laundry) : ""); }} />
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["inStockShort", supply.on_hand], ["inLaundryShort", supply.in_laundry]].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-slate-50 px-2 py-2 ring-1 ring-slate-100">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">{t(k as string)}</p>
              <p className="text-[16px] font-semibold text-[#0b1f3a]">{qtyFmt(v as number)}</p>
            </div>
          ))}
          <div className="rounded-xl bg-slate-50 px-2 py-2 ring-1 ring-slate-100">
            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">{t("unitCost")}</p>
            <p className="text-[16px] font-semibold text-[#0b1f3a]">{usd(supply.unit_cost)}</p>
          </div>
        </div>
        {mode === "report" && (
          <>
            <CheckCircles value={kind} options={[{ value: "damaged", label: t("col.damaged"), color: "#be123c" }, { value: "missing", label: t("col.missing"), color: "#b45309" }]} onChange={setKind} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("crewOptional")}</span>
                <SelectMenu value={crew} options={[{ value: "", label: t("noCrew") }, ...crews.map((c) => ({ value: c.id, label: c.name }))]} onChange={(v) => { setCrew(v); setPerson(""); }} ariaLabel={t("crewOptional")} />
              </div>
              <div>
                <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("who")}</span>
                <SelectMenu value={person} options={people} onChange={setPerson} ariaLabel={t("who")} />
              </div>
            </div>
          </>
        )}
        <label className="block max-w-[14rem]">
          <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("qty")}</span>
          <QtyInput value={qty} onChange={setQty} max={max} label={t("qty")} />
        </label>
        {mode !== "washed" && (
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{mode === "report" ? t("whatHappened") : mode === "remove" ? t("reasonReq") : t("reasonOpt")}</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={mode === "add" ? t("reasonAddPh") : mode === "remove" ? t("reasonRemovePh") : t("whatHappenedPh")} className={fld} />
          </label>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Kit normal del equipo de trabajo
// ---------------------------------------------------------------------
export function KitModal({ crew, supplies, onClose, onDone, onFail }: { crew: SupplyCrew; supplies: Supply[]; onClose: () => void; onDone: Done; onFail: Fail }) {
  const t = useTranslations("supplies");
  const err = useErr();
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(crew.supply_kit.map((k) => [k.supply_id, qtyFmt(k.qty)])));
  const [busy, setBusy] = useState(false);
  const list = supplies.filter((s) => s.is_active);
  async function save() {
    setBusy(true);
    const kit = list.map((s) => ({ supply_id: s.id, qty: num(qty[s.id] ?? "") })).filter((k) => k.qty > 0);
    const { error } = await createClient().rpc("crew_save_kit", { p_crew: crew.id, p_kit: kit });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(t("kitSaved"));
  }
  return (
    <Modal title={t("kitTitle", { crew: crew.name })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy}>{busy ? t("saving") : t("save")}</Btn></>}>
      <p className="mb-3 text-[13px] text-slate-500">{t("kitHint")}</p>
      {list.length === 0 ? <p className="rounded-lg bg-slate-50 px-3 py-3 text-[13.5px] text-slate-500">{t("noSuppliesYet")}</p> : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {list.map((s) => (
            <div key={s.id} className="grid grid-cols-[1fr_8.5rem] items-center gap-3 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2"><span className="truncate text-[14.5px] font-medium text-[#0b1f3a]">{s.name}</span><KindChip kind={s.kind} /></div>
              <QtyInput value={qty[s.id] ?? ""} onChange={(v) => setQty({ ...qty, [s.id]: v })} label={s.name} />
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Decidir un daño o faltante
// ---------------------------------------------------------------------
export function DecideModal({ incident, crews, canPay, onClose, onDone, onFail }: {
  incident: Incident; crews: SupplyCrew[]; canPay: boolean; onClose: () => void; onDone: Done; onFail: Fail;
}) {
  const t = useTranslations("supplies");
  const err = useErr();
  const [decision, setDecision] = useState<"replace" | "deduct" | "absorb">("replace");
  const [amount, setAmount] = useState(qtyFmt(incident.amount));
  const [person, setPerson] = useState(incident.person_key ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const people = useMemo(() => {
    const own = crews.filter((c) => c.id === incident.crew_id);
    const seen = new Map<string, string>();
    (own.length ? own : crews).forEach((c) => c.members.forEach((m) => seen.set(m.key, m.name)));
    if (incident.person_key && incident.person_name) seen.set(incident.person_key, incident.person_name);
    return [{ value: "", label: t("pickPerson") }, ...Array.from(seen, ([value, label]) => ({ value, label }))];
  }, [crews, incident, t]);

  async function save() {
    if (decision === "deduct" && !person) return onFail(t("e.PERSON_REQUIRED"));
    setBusy(true);
    const who = people.find((p) => p.value === person && p.value);
    const { error } = await createClient().rpc("supply_incident_decide", {
      p_id: incident.id, p_decision: decision, p_amount: num(amount), p_person_key: who?.value ?? "", p_person_name: who?.label ?? "", p_note: note,
    });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(t(`decided.${decision}`));
  }
  const opts = [
    { value: "replace" as const, label: t("dec.replace"), color: "#0f766e" },
    { value: "deduct" as const, label: t("dec.deduct"), color: "#be123c", disabled: !canPay, hint: canPay ? undefined : t("deductOwner") },
    { value: "absorb" as const, label: t("dec.absorb"), color: "#475569" },
  ];
  return (
    <Modal title={t("decideTitle")} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || (decision === "deduct" && (!person || num(amount) <= 0))}>{busy ? t("saving") : t("confirmDecision")}</Btn></>}>
      <div className="rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-slate-100">
        <p className="text-[15px] font-semibold text-[#0b1f3a]">{qtyFmt(incident.qty)} × {incident.supply_name} <span className={`ml-1 text-[12.5px] font-semibold ${incident.kind === "damaged" ? "text-red-600" : "text-amber-700"}`}>· {t(`col.${incident.kind}`)}</span></p>
        <p className="mt-0.5 text-[13px] text-slate-500">
          {[crews.find((c) => c.id === incident.crew_id)?.name, incident.person_name, incident.note].filter(Boolean).join(" · ") || t("noDetails")}
        </p>
      </div>
      <div className="mt-4 space-y-4">
        <CheckCircles value={decision} options={opts} onChange={setDecision} />
        <p className="text-[12.5px] text-slate-500">{t(`decHint.${decision}`)}</p>
        {!canPay && <p className="text-[12.5px] text-slate-400">{t("deductOwner")}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-slate-600">{decision === "deduct" ? t("deductAmount") : decision === "replace" ? t("replaceCost") : t("lossAmount")}</span>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-slate-400">$</span>
              <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className={`${fld} pl-6`} />
            </div>
          </label>
          {decision === "deduct" && (
            <div>
              <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("deductFrom")}</span>
              <SelectMenu value={person} options={people} onChange={setPerson} ariaLabel={t("deductFrom")} />
            </div>
          )}
        </div>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-slate-600">{t("note")}</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} className={fld} />
        </label>
        <p className="text-[12px] text-slate-400">{t("decisionFinal")}</p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Historial de un suministro
// ---------------------------------------------------------------------
export function MovesModal({ supply, moves, crews, onClose }: { supply: Supply; moves: SupplyMove[]; crews: SupplyCrew[]; onClose: () => void }) {
  const t = useTranslations("supplies");
  const locale = useLocale();
  const list = moves.filter((m) => m.supply_id === supply.id);
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const sign = (k: string) => (["add", "back", "washed", "replaced", "create"].includes(k) ? "+" : ["laundry", "reopen"].includes(k) ? "" : "−");
  return (
    <Modal title={t("historyOf", { name: supply.name })} onClose={onClose} footer={<Btn tone="ghost" onClick={onClose}>{t("close")}</Btn>}>
      {list.length === 0 ? <p className="text-[13.5px] text-slate-500">{t("noMoves")}</p> : (
        <ol className="relative space-y-3 border-l border-slate-200 pl-4">
          {list.map((m) => (
            <li key={m.id} className="relative">
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#14a39a] ring-4 ring-white" />
              <p className="text-[14px] text-[#0b1f3a]"><b>{t(`move.${m.kind}`)}</b> {sign(m.kind)}{qtyFmt(Number(m.qty))}{m.crew_id ? ` · ${crews.find((c) => c.id === m.crew_id)?.name ?? ""}` : ""}</p>
              <p className="text-[12.5px] text-slate-500">{fmt(m.created_at)}{m.actor_name ? ` · ${m.actor_name}` : ""}{m.note ? ` · ${m.note}` : ""}</p>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

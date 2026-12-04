"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import DatePicker from "@/components/ui/DatePicker";
import BarcodeScanner from "@/components/catalog/BarcodeScanner";
import { CheckCircles } from "@/components/inventory/supplies/SupplyBits";
import { COND_META, CONDITIONS, ToolCondition, ToolEvent, ToolLoc, ToolPerson, ToolPhoto, WorkTool, toolError } from "@/lib/work-tools";
import { Btn, ConditionChip, Modal, PhotoPick, ToolThumb, fld, lbl, uploadToolPhoto } from "./ToolBits";

type Done = (msg: string) => void;
type Fail = (msg: string) => void;

function useErr() {
  const t = useTranslations("tools");
  return (e: unknown) => {
    const { key, hint } = toolError(e as { message?: string; code?: string; hint?: string });
    return t(`e.${key}`, { hint });
  };
}

function useCondOptions() {
  const t = useTranslations("tools");
  return CONDITIONS.map((c) => ({ value: c, label: t(`cond.${c}`), color: COND_META[c].color }));
}

// Lugar exacto dentro de la bodega / van: pasillo · anaquel · casilla
function SpotFields({ aisle, shelf, bin, set }: { aisle: string; shelf: string; bin: string; set: (p: { aisle?: string; shelf?: string; bin?: string }) => void }) {
  const t = useTranslations("tools");
  return (
    <div className="grid grid-cols-3 gap-2">
      <label className="block min-w-0"><span className={lbl}>{t("aisle")}</span><input value={aisle} onChange={(e) => set({ aisle: e.target.value })} placeholder={t("aislePh")} className={fld} /></label>
      <label className="block min-w-0"><span className={lbl}>{t("shelf")}</span><input value={shelf} onChange={(e) => set({ shelf: e.target.value })} placeholder={t("shelfPh")} className={fld} /></label>
      <label className="block min-w-0"><span className={lbl}>{t("bin")}</span><input value={bin} onChange={(e) => set({ bin: e.target.value })} placeholder={t("binPh")} className={fld} /></label>
    </div>
  );
}

function useLocOptions(locations: ToolLoc[]) {
  const t = useTranslations("tools");
  return locations.map((l) => ({ value: l.id, label: `${l.name} · ${l.kind === "van" ? t("van") : t("warehouse")}` }));
}

// ---------------------------------------------------------------------
// Nueva herramienta / editar
// ---------------------------------------------------------------------
export function ToolFormModal({ companyId, tool, locations, categories, initialBarcode = "", onClose, onDone, onFail }: {
  companyId: string; tool: WorkTool | null; locations: ToolLoc[]; categories: string[]; initialBarcode?: string; onClose: () => void; onDone: (msg: string, id: string) => void; onFail: Fail;
}) {
  const t = useTranslations("tools");
  const err = useErr();
  const condOptions = useCondOptions();
  const locOptions = useLocOptions(locations);
  const [f, setF] = useState({
    name: tool?.name ?? "", category: tool?.category ?? "", brand: tool?.brand ?? "", model: tool?.model ?? "", serial: tool?.serial ?? "",
    barcode: tool?.barcode ?? initialBarcode, purchase_date: tool?.purchase_date ?? "", purchase_cost: tool?.purchase_cost != null ? String(tool.purchase_cost) : "",
    notes: tool?.notes ?? "", condition: (tool?.condition ?? "good") as ToolCondition,
    location_id: locations[0]?.id ?? "", aisle: "", shelf: "", bin: "",
  });
  const [photos, setPhotos] = useState<ToolPhoto[]>(tool?.photos ?? []);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scan, setScan] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  async function addPhoto(file: File) {
    if (photos.length >= 3) return;
    setUploading(true);
    try { const p = await uploadToolPhoto(companyId, file); setPhotos((x) => [...x, p]); }
    catch (e) { onFail((e as Error).message || t("e.save")); }
    setUploading(false);
  }

  async function save() {
    setBusy(true);
    const p_data = {
      name: f.name, category: f.category, brand: f.brand, model: f.model, serial: f.serial, barcode: f.barcode, purchase_date: f.purchase_date,
      purchase_cost: f.purchase_cost.replace(/[^\d.]/g, ""), notes: f.notes, photos,
      ...(tool ? {} : { condition: f.condition, location_id: f.location_id, spot_aisle: f.aisle, spot_shelf: f.shelf, spot_bin: f.bin }),
    };
    const { data, error } = await createClient().rpc("tool_save", { p_company: companyId, p_id: tool?.id ?? null, p_data });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(tool ? t("saved") : t("created"), String(data));
  }

  return (
    <Modal wide title={tool ? t("editTool") : t("newTool")} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || uploading || !f.name.trim()}>{busy ? t("saving") : t("save")}</Btn></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block md:col-span-2"><span className={lbl}>{t("name")} *</span>
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("namePh")} className={fld} autoFocus /></label>
        <label className="block"><span className={lbl}>{t("category")}</span>
          <input value={f.category} onChange={(e) => set({ category: e.target.value })} list="bp-tool-cats" placeholder={t("categoryPh")} className={fld} />
          <datalist id="bp-tool-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label className="block"><span className={lbl}>{t("barcode")}</span>
          <span className="flex gap-2">
            <input value={f.barcode} onChange={(e) => set({ barcode: e.target.value })} placeholder={t("barcodePh")} className={`${fld} font-mono`} />
            <button type="button" onClick={() => setScan(true)} aria-label={t("scan")} title={t("scan")}
              className="flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#0f766e] hover:border-[#0f766e]">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 8v8M10 8v8M13 8v8M16.5 8v8" /></svg>
            </button>
          </span>
          <span className="mt-1 block text-[12px] text-slate-500">{t("barcodeHint")}</span></label>
        <label className="block"><span className={lbl}>{t("brand")}</span><input value={f.brand} onChange={(e) => set({ brand: e.target.value })} className={fld} /></label>
        <label className="block"><span className={lbl}>{t("model")}</span><input value={f.model} onChange={(e) => set({ model: e.target.value })} className={fld} /></label>
        <label className="block"><span className={lbl}>{t("serial")}</span><input value={f.serial} onChange={(e) => set({ serial: e.target.value })} className={`${fld} font-mono`} /></label>
        <div className="grid grid-cols-2 gap-2">
          <div><span className={lbl}>{t("purchaseDate")}</span><DatePicker value={f.purchase_date} onChange={(v) => set({ purchase_date: v })} /></div>
          <label className="block"><span className={lbl}>{t("purchaseCost")}</span>
            <input value={f.purchase_cost} inputMode="decimal" onChange={(e) => set({ purchase_cost: e.target.value.replace(/[^\d.]/g, "") })} placeholder="0.00" className={fld} /></label>
        </div>

        {!tool && (
          <div className="rounded-xl border border-slate-200 bg-[#fafbfc] p-3.5 md:col-span-2">
            <p className="mb-2 text-[14px] font-semibold text-[#0b1f3a]">{t("whereStored")}</p>
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <div><span className={lbl}>{t("location")}</span><SelectMenu value={f.location_id} options={locOptions} onChange={(v) => set({ location_id: v })} ariaLabel={t("location")} /></div>
              <SpotFields aisle={f.aisle} shelf={f.shelf} bin={f.bin} set={(p) => set(p)} />
            </div>
            <p className="mb-2 mt-4 text-[13px] font-semibold text-slate-600">{t("condition")}</p>
            <CheckCircles value={f.condition} options={condOptions} onChange={(v) => set({ condition: v })} />
          </div>
        )}

        <div className="md:col-span-2">
          <span className={lbl}>{t("photos")} <span className="font-normal text-slate-400">({photos.length}/3)</span></span>
          <div className="flex flex-wrap items-center gap-3">
            {photos.map((p) => (
              <span key={p.path} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="h-20 w-20 rounded-xl object-cover ring-1 ring-slate-200" />
                <button type="button" onClick={() => setPhotos((x) => x.filter((y) => y.path !== p.path))} aria-label={t("removePhoto")}
                  className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[12px] text-red-600 shadow ring-1 ring-red-100 hover:bg-red-50">✕</button>
              </span>
            ))}
            {photos.length < 3 && <PhotoPick photo={null} busy={uploading} onPick={addPhoto} onClear={() => {}} />}
          </div>
        </div>
        <label className="block md:col-span-2"><span className={lbl}>{t("notes")}</span>
          <textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} placeholder={t("notesPh")}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15" /></label>
      </div>
      <BarcodeScanner open={scan} onClose={() => setScan(false)} onCode={(c) => { set({ barcode: c }); setScan(false); }} />
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Prestar · pasar · guardar en bodega/van
//   Oficina: las tres opciones. Quien la tiene (holder): regresarla a la bodega/van o pasarla a otra persona de la app.
// ---------------------------------------------------------------------
type Target = "location" | "member" | "person";
export function MoveModal({ companyId, tool, locations, team, holder = false, meId, startWith, onClose, onDone, onFail }: {
  companyId: string; tool: WorkTool; locations: ToolLoc[]; team: ToolPerson[]; holder?: boolean; meId?: string; startWith?: Target;
  onClose: () => void; onDone: Done; onFail: Fail;
}) {
  const t = useTranslations("tools");
  const err = useErr();
  const condOptions = useCondOptions();
  const locOptions = useLocOptions(locations);
  const [target, setTarget] = useState<Target>(startWith ?? (tool.holder_kind === "location" ? "member" : "location"));
  const [loc, setLoc] = useState(tool.location_id ?? locations[0]?.id ?? "");
  const [spot, setSpot] = useState({ aisle: tool.spot_aisle ?? "", shelf: tool.spot_shelf ?? "", bin: tool.spot_bin ?? "" });
  const [user, setUser] = useState("");
  const [person, setPerson] = useState({ name: "", phone: "" });
  const [cond, setCond] = useState<ToolCondition>(tool.condition);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<ToolPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const people = useMemo(() => team.filter((p) => p.user_id !== tool.holder_user_id && p.user_id !== (holder ? meId : undefined))
    .map((p) => ({ value: p.user_id, label: p.full_name })), [team, tool.holder_user_id, holder, meId]);

  const ready = target === "location" ? Boolean(loc) : target === "member" ? Boolean(user) : person.name.trim().length > 0;

  async function pick(file: File) {
    setUploading(true);
    try { setPhoto(await uploadToolPhoto(companyId, file)); } catch (e) { onFail((e as Error).message || t("e.save")); }
    setUploading(false);
  }

  async function save() {
    setBusy(true);
    const p_to = target === "location" ? { kind: "location", location_id: loc, ...spot } : target === "member" ? { kind: "member", user_id: user } : { kind: "person", ...person };
    const { error } = await createClient().rpc("tool_move", { p_tool: tool.id, p_to, p_condition: cond, p_note: note, p_photo_url: photo?.url ?? null, p_photo_path: photo?.path ?? null });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(target === "location" ? t("storedOk") : t("handedOk"));
  }

  const tabs: Target[] = holder ? ["location", "member"] : ["location", "member", "person"];
  return (
    <Modal title={holder ? (target === "location" ? t("returnTitle", { name: tool.name }) : t("passTitle", { name: tool.name })) : t("moveTitle", { name: tool.name })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || uploading || !ready}>{busy ? t("saving") : target === "location" ? (holder ? t("giveBack") : t("store")) : t("handOver")}</Btn></>}>
      <div className="mb-4 flex items-center gap-3 rounded-xl bg-[#f7faf9] p-3 ring-1 ring-slate-100">
        <ToolThumb tool={tool} size={40} />
        <div className="min-w-0"><p className="truncate text-[14.5px] font-semibold text-[#0b1f3a]">{tool.name}</p><ConditionChip c={tool.condition} small /></div>
      </div>

      {tabs.length > 1 && (
        <>
          <p className="mb-2 text-[13px] font-semibold text-slate-600">{t("whereTo")}</p>
          <CheckCircles value={target} onChange={setTarget} options={[
            { value: "location", label: holder ? t("toReturn") : t("toStorage"), color: "#0f766e" },
            { value: "member", label: t("toMember"), color: "#2563eb" },
            { value: "person", label: t("toPerson"), color: "#b45309" },
          ]} />
        </>
      )}

      <div className="mt-4 space-y-3">
        {target === "location" && (
          <>
            <div><span className={lbl}>{t("location")}</span><SelectMenu value={loc} options={locOptions} onChange={setLoc} ariaLabel={t("location")} /></div>
            <SpotFields aisle={spot.aisle} shelf={spot.shelf} bin={spot.bin} set={(p) => setSpot((x) => ({ ...x, ...p }))} />
          </>
        )}
        {target === "member" && (
          <div>
            <span className={lbl}>{t("who")}</span>
            <SearchSelect value={user} options={people} onChange={setUser} placeholder={t("whoPh")} ariaLabel={t("who")} />
            <p className="mt-1.5 text-[12.5px] text-slate-500">{t("memberHint")}</p>
          </div>
        )}
        {target === "person" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className={lbl}>{t("personName")} *</span><input value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} placeholder={t("personNamePh")} className={fld} /></label>
            <label className="block"><span className={lbl}>{t("phone")}</span><input value={person.phone} inputMode="tel" onChange={(e) => setPerson({ ...person, phone: e.target.value })} className={fld} /></label>
            <p className="text-[12.5px] text-slate-500 sm:col-span-2">{t("personHint")}</p>
          </div>
        )}

        <div>
          <p className="mb-2 text-[13px] font-semibold text-slate-600">{t("condNow")}</p>
          <CheckCircles value={cond} options={condOptions} onChange={setCond} />
        </div>
        <label className="block"><span className={lbl}>{t("note")}</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePh")} className={fld} /></label>
        <div><span className={lbl}>{t("photoOpt")}</span><PhotoPick photo={photo} busy={uploading} onPick={pick} onClear={() => setPhoto(null)} /></div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Cambiar la condición (oficina o quien la tiene). Con falla o mantenimiento hay que decir qué pasó.
// ---------------------------------------------------------------------
export function ConditionModal({ companyId, tool, onClose, onDone, onFail }: { companyId: string; tool: WorkTool; onClose: () => void; onDone: Done; onFail: Fail }) {
  const t = useTranslations("tools");
  const err = useErr();
  const condOptions = useCondOptions();
  const [cond, setCond] = useState<ToolCondition>(tool.condition);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<ToolPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const needNote = cond !== "good" && cond !== "repaired";
  async function pick(file: File) {
    setUploading(true);
    try { setPhoto(await uploadToolPhoto(companyId, file)); } catch (e) { onFail((e as Error).message || t("e.save")); }
    setUploading(false);
  }
  async function save() {
    setBusy(true);
    const { error } = await createClient().rpc("tool_set_condition", { p_tool: tool.id, p_condition: cond, p_note: note, p_photo_url: photo?.url ?? null, p_photo_path: photo?.path ?? null });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(t("condSaved"));
  }
  return (
    <Modal title={t("condTitle", { name: tool.name })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn onClick={save} disabled={busy || uploading || (needNote && !note.trim()) || (cond === tool.condition && !note.trim())}>{busy ? t("saving") : t("save")}</Btn></>}>
      <CheckCircles value={cond} options={condOptions} onChange={setCond} />
      <label className="mt-4 block"><span className={lbl}>{needNote ? `${t("whatHappened")} *` : t("note")}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("whatHappenedPh")} className={fld} /></label>
      <div className="mt-3"><span className={lbl}>{t("photoOpt")}</span><PhotoPick photo={photo} busy={uploading} onPick={pick} onClear={() => setPhoto(null)} /></div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Archivar (ya no se usa) — nunca se borra
// ---------------------------------------------------------------------
export function ArchiveModal({ tool, onClose, onDone, onFail }: { tool: WorkTool; onClose: () => void; onDone: Done; onFail: Fail }) {
  const t = useTranslations("tools");
  const err = useErr();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await createClient().rpc("tool_archive", { p_tool: tool.id, p_active: false, p_reason: reason });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(t("archivedOk"));
  }
  return (
    <Modal title={t("archiveTitle", { name: tool.name })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn tone="danger" onClick={save} disabled={busy || !reason.trim()}>{t("archive")}</Btn></>}>
      <p className="text-[14px] text-slate-600">{t("archiveMsg")}</p>
      <label className="mt-3 block"><span className={lbl}>{t("reason")} *</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} className={fld} autoFocus /></label>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Quien la recibe confirma en qué condición le llegó
// ---------------------------------------------------------------------
export function ConfirmModal({ event, toolName, onClose, onDone, onFail }: { event: ToolEvent; toolName: string; onClose: () => void; onDone: Done; onFail: Fail }) {
  const t = useTranslations("tools");
  const err = useErr();
  const condOptions = useCondOptions();
  const [cond, setCond] = useState<ToolCondition>((event.condition as ToolCondition) ?? "good");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(ok: boolean) {
    setBusy(true);
    const { error } = await createClient().rpc("tool_confirm", { p_event: event.id, p_ok: ok, p_condition: ok ? null : cond, p_note: ok ? "" : note });
    setBusy(false);
    if (error) return onFail(err(error));
    onDone(ok ? t("confirmedOk") : t("disputedOk"));
  }
  return (
    <Modal title={t("notAsSaidTitle", { name: toolName })} onClose={onClose}
      footer={<><Btn tone="ghost" onClick={onClose}>{t("cancel")}</Btn><Btn tone="danger" onClick={() => send(false)} disabled={busy || !note.trim()}>{t("sendReport")}</Btn></>}>
      <p className="text-[14px] text-slate-600">{t("notAsSaidMsg", { cond: t(`cond.${event.condition ?? "good"}`) })}</p>
      <p className="mb-2 mt-4 text-[13px] font-semibold text-slate-600">{t("howItArrived")}</p>
      <CheckCircles value={cond} options={condOptions} onChange={setCond} />
      <label className="mt-4 block"><span className={lbl}>{t("whatHappened")} *</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("disputePh")} className={fld} autoFocus /></label>
    </Modal>
  );
}

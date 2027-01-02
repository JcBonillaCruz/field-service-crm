// Paso N.3 · Ayuda: lo que comparten la app, el panel y los correos
export type SupportMsg = { id: string; from_admin: boolean; author_name: string | null; body: string; created_at: string };
export type SupportItem = { id: string; number: number; kind: "ticket" | "idea"; topic: string; message: string; status: string; created_at: string; updated_at: string; messages: SupportMsg[] };
export type AdminSupportItem = SupportItem & { email: string; name: string | null; phone: string | null; page: string | null; lang: string | null; company_id: string | null; company: string | null };
export const TICKET_STATUS = ["open", "answered", "closed"] as const;
export const IDEA_STATUS = ["open", "planned", "done", "declined"] as const;
export const statusList = (kind: string): readonly string[] => (kind === "idea" ? [...IDEA_STATUS, "answered"] : TICKET_STATUS);
export const STATUS_TONE: Record<string, string> = {
  open: "bg-[#fdeee6] text-[#c25a26]", answered: "bg-[#e9f1fb] text-[#2f6db0]", closed: "bg-slate-100 text-slate-600",
  planned: "bg-[#f3eefc] text-[#6d4bb8]", done: "bg-[#e2f3ef] text-[#0f766e]", declined: "bg-slate-100 text-slate-600",
};
export const HELP_EVENT = "bp-help";
export type HelpTab = "ticket" | "idea" | "mine";
export const openHelp = (tab: HelpTab = "ticket", topic?: string) => window.dispatchEvent(new CustomEvent(HELP_EVENT, { detail: { tab, topic } }));

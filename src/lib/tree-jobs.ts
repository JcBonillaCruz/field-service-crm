import type { TreePermit, TreeRisk, TreeWork, Wood } from "@/lib/trees";

// Paso M.4b · Lo que llega de tree_job_page (sin precios: también lo ve la cuadrilla)
export type JobTree = { id: string; name: string; n: number; work: TreeWork; height: number; dbh: number; stump: boolean; wires: boolean; risks: TreeRisk[]; photo: string | null;
  line_at?: string; line_by?: string; done_at?: string; done_by?: string };
export type TreeDay = { gear?: string[]; safety?: string[]; safe_at?: string; safe_by?: string; loads?: number; final?: string[]; note?: string | null; closed_at?: string; closed_by?: string };
export type TreeJobPage = { trees: JobTree[]; days: Record<string, TreeDay>; wood: Wood; loads: number; permit: TreePermit; fill: Record<string, boolean>;
  moved: { job_id: string; number: string; names: string; wires: boolean | null; priced: boolean }[]; parent: { id: string; number: string } | null };
export const SAFETY = ["ppe", "zone", "ropes", "plan", "aid"] as const;
export const FINALS = ["clean", "damage", "shown"] as const;
// En espera: tiene cables de luz y nadie ha confirmado que la compañía cortó o cubrió la línea
export const isHeld = (t: JobTree) => t.wires && !t.line_at && !t.done_at;
export const openTrees = (l: JobTree[]) => l.filter((t) => !t.done_at);
// Zona sin gente: el doble del árbol más alto que falta por cortar
export const zoneOf = (l: JobTree[]) => Math.max(0, ...openTrees(l).filter((t) => t.work !== "stump").map((t) => t.height * 2));
export const gearFor = (l: JobTree[]) => [...(l.some((t) => t.work !== "stump") ? ["chipper", "saws", "ropes"] : []), ...(l.some((t) => t.work === "stump" || t.stump) ? ["grinder"] : [])];
export type TreeCal = { id: string; customer_name: string; visit_at: string; street: string | null; todo: boolean };

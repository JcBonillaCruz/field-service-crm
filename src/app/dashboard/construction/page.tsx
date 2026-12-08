import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";

// Paso C.1 · Construcción: por ahora el inicio es Plantillas de etapas (el Tablero llega en C.6)
export default async function ConstructionIndexPage() {
  const { current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  redirect("/dashboard/construction/templates");
}

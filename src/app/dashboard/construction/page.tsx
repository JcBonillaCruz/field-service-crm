import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";

// Paso C.6 · Construcción: el inicio es el Tablero
export default async function ConstructionIndexPage() {
  const { current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  redirect("/dashboard/construction/dashboard");
}

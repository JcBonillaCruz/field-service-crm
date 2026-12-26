import { redirect } from "next/navigation";
import { formRedirect } from "@/lib/form-window";

// Nuevo plan es una ventana flotante (NewJobHost). Abierta directo: la lista de planes con la ventana encima.
export default function Page({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  redirect(formRedirect("/dashboard/jobs/plans", "/dashboard/jobs/plans/new", searchParams));
}

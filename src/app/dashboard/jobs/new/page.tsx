import { redirect } from "next/navigation";
import { formRedirect } from "@/lib/form-window";

// Nuevo trabajo es una ventana flotante (NewJobHost). Abierta directo: Agenda con la ventana encima.
export default function Page({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  redirect(formRedirect("/dashboard/jobs/schedule", "/dashboard/jobs/new", searchParams));
}

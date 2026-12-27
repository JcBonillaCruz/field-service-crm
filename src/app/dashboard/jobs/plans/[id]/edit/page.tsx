import { redirect } from "next/navigation";
import { formRedirect } from "@/lib/form-window";

// Editar un plan es una ventana flotante (NewJobHost). Abierta directo: la ficha del plan con la ventana encima.
export default function Page({ params }: { params: { id: string } }) {
  redirect(formRedirect(`/dashboard/jobs/plans/${params.id}`, `/dashboard/jobs/plans/${params.id}/edit`));
}

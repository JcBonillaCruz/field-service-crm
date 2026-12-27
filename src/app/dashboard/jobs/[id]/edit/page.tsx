import { redirect } from "next/navigation";
import { formRedirect } from "@/lib/form-window";

// Editar un trabajo es una ventana flotante (NewJobHost). Abierta directo: la ficha del trabajo con la ventana encima.
export default function Page({ params }: { params: { id: string } }) {
  redirect(formRedirect(`/dashboard/jobs/${params.id}`, `/dashboard/jobs/${params.id}/edit`));
}

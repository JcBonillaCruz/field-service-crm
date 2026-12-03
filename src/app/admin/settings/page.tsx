import { redirect } from "next/navigation";

// Paso 6.27: Settings ahora es una ventana flotante (se abre desde el menú). El enlace viejo la abre sobre el Overview.
export default function AdminSettings() { redirect("/admin?settings=1"); }

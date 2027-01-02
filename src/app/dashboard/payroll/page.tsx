import { redirect } from "next/navigation";

// Paso N.1b: Nómina vive en Equipo. Esta dirección vieja lleva a la nueva.
export default function PayrollPage() {
  redirect("/dashboard/team/payroll");
}

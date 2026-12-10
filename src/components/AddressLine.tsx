"use client";

import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import type { PlaceAddress } from "@/lib/places";

// Paso C.0f: dirección en una sola línea con sugerencias de Google (la de la compañía, la del PDF, QR…)
export const placeLine = (a: PlaceAddress) => [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && x.trim()).join(", ");

export default function AddressLine({ id, value, onChange, placeholder, className, label }: {
  id?: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string; label?: string;
}) {
  return (
    <StreetAutocomplete id={id} value={value} onChange={onChange} onPick={(a) => onChange(placeLine(a))} country="US" placeholder={placeholder}
      className={className} inputProps={{ autoComplete: "bp-off", "data-lpignore": "true", "data-1p-ignore": "true", ...(label ? { "aria-label": label } : {}) }} />
  );
}

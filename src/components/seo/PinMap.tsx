"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { TILE_ATTR, TILE_URL } from "@/lib/live-map";

// Paso M.5e3 · Mapa chico con un solo punto: el negocio
export default function PinMap({ lat, lng, label }: { lat: number; lng: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { center: [lat, lng], zoom: 15, zoomControl: false, scrollWheelZoom: false, dragging: !L.Browser.mobile, keyboard: false });
    L.control.zoom({ position: "topright" }).addTo(m);
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: TILE_ATTR }).addTo(m);
    L.marker([lat, lng], { keyboard: false, interactive: false, icon: L.divIcon({ className: "", iconSize: [34, 42], iconAnchor: [17, 41],
      html: `<svg viewBox="0 0 34 42" width="34" height="42" aria-hidden="true"><path d="M17 41s15-14.3 15-25A15 15 0 0 0 2 16c0 10.7 15 25 15 25z" fill="#0b1f3a" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>` }) }).addTo(m);
    const ro = new ResizeObserver(() => m.invalidateSize({ animate: false })); ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); };
  }, [lat, lng]);
  return <div ref={box} role="img" aria-label={label} className="relative isolate z-0 h-[190px] w-full overflow-hidden rounded-[11px] border border-[#dfe6ea]" />;
}

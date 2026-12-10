"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { TILE_ATTR, TILE_URL, esc } from "@/lib/live-map";

// Paso QR.1 · Mapa de escaneos: un círculo por lugar (más grande = más escaneos). La ubicación es aproximada (por ciudad).
export type ScanPlace = { lat: number; lng: number; label: string; count: number };
export default function QrScanMap({ places, scansWord }: { places: ScanPlace[]; scansWord: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: false, scrollWheelZoom: false }).setView([32.9, -96.9], 9);
    L.control.zoom({ position: "topright" }).addTo(m);
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: TILE_ATTR }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; layer.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const max = Math.max(1, ...places.map((p) => p.count));
    places.forEach((p) => {
      L.circleMarker([p.lat, p.lng], { radius: 7 + 16 * Math.sqrt(p.count / max), color: "#0f766e", weight: 2, fillColor: "#14a39a", fillOpacity: 0.35 })
        .bindTooltip(`${esc(p.label)} · ${p.count} ${esc(scansWord)}`).addTo(g);
    });
    if (places.length === 1) m.setView([places[0].lat, places[0].lng], 10);
    else if (places.length) m.fitBounds(L.latLngBounds(places.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { padding: [30, 30], maxZoom: 11 });
  }, [places, scansWord]);
  return <div ref={box} className="h-full w-full" />;
}

"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { TILE_ATTR, TILE_URL, esc } from "@/lib/live-map";
import type { Plan } from "@/lib/routes";

// =====================================================================
// Paso 11.3 · Mapa de una ruta: salida, paradas numeradas en el orden nuevo, regreso y la línea.
// =====================================================================
const HOME = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.5 10 4l6.5 5.5M5.5 8.5V16h9V8.5"/></svg>';
const FLAG = '<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17V3.5M5 4h9l-2 3 2 3H5"/></svg>';

export default function RouteMap({ plan, color, labels }: { plan: Plan | null; color: string; labels: { start: string; end: string } }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: false }).setView([32.9, -96.9], 9);
    L.control.zoom({ position: "topright" }).addTo(m);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTR }).addTo(m);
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
    if (!plan) return;
    const pts: L.LatLngTuple[] = [];
    if (plan.geometry.length > 1) {
      L.polyline(plan.geometry, { color: "#ffffff", weight: 8, opacity: 0.9, lineJoin: "round" }).addTo(g);
      L.polyline(plan.geometry, { color, weight: 4.5, opacity: 0.9, lineJoin: "round" }).addTo(g);
      plan.geometry.forEach((p) => pts.push(p));
    }
    const icon = (html: string, size = 28) => L.divIcon({ className: "", html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
    if (plan.start) {
      L.marker([plan.start.lat, plan.start.lng], { icon: icon(`<div class="bp-rt-end" style="--c:#0b1f3a">${HOME}</div>`), zIndexOffset: 300 })
        .bindTooltip(`${esc(labels.start)} · ${esc(plan.start.label)}`).addTo(g);
      pts.push([plan.start.lat, plan.start.lng]);
    }
    if (plan.end && !(plan.start && plan.end.lat === plan.start.lat && plan.end.lng === plan.start.lng)) {
      L.marker([plan.end.lat, plan.end.lng], { icon: icon(`<div class="bp-rt-end" style="--c:#64748b">${FLAG}</div>`), zIndexOffset: 300 })
        .bindTooltip(`${esc(labels.end)} · ${esc(plan.end.label)}`).addTo(g);
      pts.push([plan.end.lat, plan.end.lng]);
    }
    plan.stops.forEach((s, i) => {
      L.marker([s.lat, s.lng], { icon: icon(`<div class="bp-rt-pin" style="--c:${color}"><span>${i + 1}</span></div>`), zIndexOffset: 500 })
        .bindTooltip(`${i + 1}. ${esc(s.customer_name)}`).addTo(g);
      pts.push([s.lat, s.lng]);
    });
    if (pts.length === 1) m.setView(pts[0], 13);
    else if (pts.length) m.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 15 });
  }, [plan, color, labels.start, labels.end]);

  return (
    <div className="relative isolate z-0 h-full w-full overflow-hidden">
      <style>{`
        .bp-rt-pin{width:28px;height:28px;border-radius:9999px;background:var(--c);border:2.5px solid #fff;box-shadow:0 2px 6px rgba(15,40,60,.35);display:flex;align-items:center;justify-content:center;color:#fff;font:700 12.5px/1 system-ui,sans-serif;transition:transform .12s}
        .bp-rt-pin:hover{transform:scale(1.15)}
        .bp-rt-end{width:28px;height:28px;border-radius:8px;background:var(--c);border:2.5px solid #fff;box-shadow:0 2px 6px rgba(15,40,60,.35);display:flex;align-items:center;justify-content:center}
        .leaflet-container{font-family:inherit;background:#eef2f5}
      `}</style>
      <div ref={box} className="h-full w-full" />
    </div>
  );
}

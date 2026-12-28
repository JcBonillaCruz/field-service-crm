"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { TILE_ATTR, TILE_URL, esc } from "@/lib/live-map";
import { rankColor } from "@/components/seo/SeoSpark";

// Paso M.5d · Un escaneo de Local Falcon sobre el mapa de calles: en qué lugar sale en cada punto. 0 = no sale entre los primeros 20.
export type Points = [number, number, number][];
export default function SeoGridMap({ points, none }: { points: Points; none: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current || !points.length) return;
    // En el celular el dedo baja la página; el mapa se mueve con dos dedos
    const m = L.map(box.current, { zoomControl: false, scrollWheelZoom: false, dragging: !L.Browser.mobile, zoomSnap: 0.25, zoomDelta: 0.5, keyboard: false });
    L.control.zoom({ position: "topright" }).addTo(m);
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: TILE_ATTR }).addTo(m);
    const g = L.layerGroup().addTo(m), all = L.latLngBounds(points.map((p) => [p[0], p[1]] as L.LatLngTuple));
    // En mapas angostos se deja lugar a la derecha para que los botones no tapen un punto
    const fit = () => { const w = box.current?.clientWidth ?? 400, pad = Math.max(16, Math.min(34, w / 16)); m.fitBounds(all, { paddingTopLeft: [pad, pad], paddingBottomRight: [w < 700 ? 60 : pad, pad], animate: false }); };
    const draw = () => {
      g.clearLayers();
      const xy = points.map((p) => m.latLngToLayerPoint([p[0], p[1]]));
      // La distancia al punto más cercano manda el tamaño del círculo
      let near = 60; const a = xy[Math.floor(xy.length / 2)];
      if (a) for (const b of xy) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 1 && d < near) near = d; }
      const s = Math.max(9, Math.min(44, Math.round(near * 0.86))), fs = Math.max(9, Math.min(14, s * 0.34));
      points.forEach((p) => {
        const c = rankColor(p[2]);
        L.marker([p[0], p[1]], { keyboard: false, interactive: false, icon: L.divIcon({ className: "", iconSize: [s, s], iconAnchor: [s / 2, s / 2],
          html: `<span style="display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:${s}px;height:${s}px;border-radius:99px;border:${s > 20 ? 2 : 1}px solid #fff;background:${c.bg};color:${c.ink};font:700 ${fs}px/1 Poppins,sans-serif;box-shadow:0 ${s > 20 ? "3px 8px" : "1px 3px"} rgba(11,31,58,.38),0 1px 2px rgba(11,31,58,.3)">${s >= 20 ? (p[2] || esc(none)) : ""}</span>` }) }).addTo(g);
      });
    };
    fit(); draw(); m.on("zoomend", draw);
    let w = box.current.clientWidth;
    const ro = new ResizeObserver(() => { const n = box.current?.clientWidth ?? w; if (n === w) return; w = n; m.invalidateSize({ animate: false }); fit(); draw(); });
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); };
  }, [points, none]);
  return <div ref={box} className="h-full w-full !bg-white [&_.leaflet-tile-pane]:opacity-60 [&_.leaflet-tile-pane]:saturate-[.25]" />;
}

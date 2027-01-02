"use client";

import { useEffect, useState } from "react";

// 2 ene 2027 · Si una pantalla se cae mientras carga, nunca sale el error en blanco del navegador:
// primero el círculo de carga (casi siempre se arregla sola al llegar la pantalla siguiente) y, si no, un botón para recargar.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const [stuck, setStuck] = useState(false);
  const es = typeof document === "undefined" || !/NEXT_LOCALE=en|bp_lang=en/.test(document.cookie);
  useEffect(() => { console.error(error); const t = setTimeout(() => setStuck(true), 3500); return () => clearTimeout(t); }, [error]);
  return (
    <html lang={es ? "es" : "en"}>
      <body style={{ margin: 0, minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, background: "#fff", color: "#0b1f3a", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 24 }}>
        <style>{"@keyframes s{to{transform:rotate(360deg)}}"}</style>
        {!stuck ? <span aria-label={es ? "Cargando" : "Loading"} style={{ width: 32, height: 32, borderRadius: "50%", border: "3px solid #d7f1eb", borderTopColor: "#0f766e", animation: "s .8s linear infinite" }} /> : <>
          <p style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{es ? "Esta pantalla no cargó bien" : "This screen didn't load correctly"}</p>
          <button onClick={() => window.location.reload()} style={{ border: 0, borderRadius: 12, background: "#0b1f3a", color: "#fff", fontWeight: 600, fontSize: 15, padding: "12px 22px" }}>{es ? "Cargar otra vez" : "Reload"}</button>
        </>}
      </body>
    </html>
  );
}

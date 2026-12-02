"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { trustThisDevice } from "@/lib/device-client";

// =====================================================================
// Paso 6.23 · "Continuar con Google" con el botón oficial de Google, cargado desde nuestra página.
// Así Google muestra "BrightPro" y app.brightproapp.com (no la dirección de Supabase) y es gratis.
// Solo aparece cuando existe NEXT_PUBLIC_GOOGLE_CLIENT_ID (nada de "Soon").
// =====================================================================
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

type GoogleId = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const googleEnabled = Boolean(CLIENT_ID);

export default function GoogleButton({ onError, onStart, next }: { onError: (m: "google" | "noAccount") => void; onStart: () => void; next: string }) {
  const box = useRef<HTMLDivElement>(null);
  const locale = useLocale();
  const [width, setWidth] = useState(0);
  const cb = useRef({ onError, onStart, next });
  cb.current = { onError, onStart, next };

  useEffect(() => {
    if (!CLIENT_ID || !box.current) return;
    setWidth(Math.min(400, Math.round(box.current.getBoundingClientRect().width)));
  }, []);

  useEffect(() => {
    if (!CLIENT_ID || !width) return;
    let alive = true;
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const start = async () => {
      const g = window.google?.accounts.id; if (!g || !alive || !box.current) return;
      g.initialize({
        client_id: CLIENT_ID, nonce: await sha256(raw), ux_mode: "popup", use_fedcm_for_prompt: true,
        callback: async ({ credential }: { credential: string }) => {
          cb.current.onStart();
          const { error } = await createClient().auth.signInWithIdToken({ provider: "google", token: credential, nonce: raw });
          if (error) return cb.current.onError("google");
          await trustThisDevice();
          window.location.assign(cb.current.next);
        },
      });
      g.renderButton(box.current, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "rectangular", logo_alignment: "center", width, locale: locale === "es" ? "es" : "en" });
    };
    if (window.google?.accounts?.id) start();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = start;
      document.head.appendChild(s);
    }
    return () => { alive = false; };
  }, [width, locale]);

  if (!CLIENT_ID) return null;
  return <div ref={box} className="flex min-h-[44px] w-full justify-center" />;
}

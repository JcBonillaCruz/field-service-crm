"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { APP_VERSION } from "@/lib/version";

// =====================================================================
// Paso 8 · Pantalla de permiso del conector (Supabase Auth → OAuth Server → Authorization path = /oauth/consent).
// La IA del cliente (Claude, ChatGPT…) lo manda aquí. Si no hay sesión, primero el inicio de sesión normal de BrightPro
// y luego regresa. Se le dice claro qué podrá hacer la IA y la persona decide: Permitir o Cancelar.
// =====================================================================
// Paso 8b: solo se conectan las apps de IA conocidas (a dónde regresa al terminar). Cualquier otra se rechaza sola.
// Para agregar otra: variable NEXT_PUBLIC_AI_REDIRECT_HOSTS en Vercel (dominios separados por coma).
const KNOWN: Record<string, string> = { "claude.ai": "Claude", "claude.com": "Claude", "chatgpt.com": "ChatGPT", "chat.openai.com": "ChatGPT", "openai.com": "ChatGPT",
  // Gemini (app de Google): regresa por su relay de OAuth. Solo ese subdominio, no todo googleusercontent.com
  "oauth-redirect.googleusercontent.com": "Gemini" };
const EXTRA = (process.env.NEXT_PUBLIC_AI_REDIRECT_HOSTS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
function hostOf(u: string) { try { return new URL(u).hostname.toLowerCase(); } catch { return ""; } }
function knownApp(redirect: string): { host: string; name: string | null; ok: boolean } {
  const host = hostOf(redirect);
  let secure = false;
  try { secure = new URL(redirect).protocol === "https:"; } catch { /* dirección rara */ }
  const hit = Object.keys(KNOWN).find((h) => host === h || host.endsWith(`.${h}`));
  const extra = EXTRA.some((h) => host === h || host.endsWith(`.${h}`));
  return { host, name: hit ? KNOWN[hit] : null, ok: secure && Boolean(hit || extra) };
}

type Details = { authorization_id: string; redirect_uri: string; client: { id: string; name: string; uri: string; logo_uri: string }; user: { id: string; email: string }; scope: string };

export default function ConsentPage() {
  const t = useTranslations("aiConsent");
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "allow" | "deny" | "switch">("");
  const [id, setId] = useState("");
  const [refused, setRefused] = useState("");

  useEffect(() => {
    const authId = new URLSearchParams(window.location.search).get("authorization_id") || "";
    setId(authId);
    if (!authId) { setError(t("missing")); return; }
    const sb = createClient();
    (async () => {
      const { data: u } = await sb.auth.getUser();
      if (!u.user) {
        window.location.replace(`/?next=${encodeURIComponent(`/oauth/consent?authorization_id=${authId}`)}`);
        return;
      }
      const { data, error } = await sb.auth.oauth.getAuthorizationDetails(authId);
      if (error || !data) { setError(error?.message ? t("failed", { m: error.message }) : t("expired")); return; }
      if (!("authorization_id" in data)) { window.location.replace(data.redirect_url); return; } // ya lo había permitido
      const d = data as Details;
      const k = knownApp(d.redirect_uri);
      if (!k.ok) {
        // App desconocida: se rechaza aquí mismo y NO se manda a la persona a esa dirección
        await sb.auth.oauth.denyAuthorization(authId, { skipBrowserRedirect: true });
        setRefused(k.host || "?");
        return;
      }
      setDetails(d);
    })();
  }, [t]);

  async function decide(allow: boolean) {
    if (!id || busy) return;
    setBusy(allow ? "allow" : "deny"); setError("");
    const sb = createClient();
    const { data, error } = allow
      ? await sb.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await sb.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (error || !data?.redirect_url) { setBusy(""); setError(t("failed", { m: error?.message ?? "" })); return; }
    window.location.assign(data.redirect_url);
  }
  async function switchAccount() {
    setBusy("switch");
    await createClient().auth.signOut();
    window.location.replace(`/?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);
  }

  const k = details ? knownApp(details.redirect_uri) : null;
  const app = k?.name || details?.client.name || t("yourAi");
  const can = [t("can1"), t("can2"), t("can3"), t("can4")];
  const never = [t("never1"), t("never2")];

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] px-4 py-10">
      <div className="w-full max-w-[440px]">
        <div className="mb-6 flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-brightpro.png" alt="BrightPro" width={160} height={44} className="h-9 w-auto" />
        </div>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_10px_40px_rgba(15,40,60,0.08)]">
          {!details && !error && !refused && (
            <div className="flex flex-col items-center gap-3 px-6 py-14 text-[14px] text-slate-500">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-[#cfe9e3] border-t-[#0f766e]" aria-hidden="true" />
              {t("loading")}
            </div>
          )}
          {refused && (
            <div className="px-6 py-10 text-center">
              <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#fdecec] text-[#c03434]">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6zM9.5 9.5l5 5M14.5 9.5l-5 5" /></svg>
              </span>
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("refusedTitle")}</p>
              <p className="mt-2 text-[14px] text-slate-500">{t("refused", { host: refused })}</p>
              <a href="/dashboard" className="mt-5 inline-block whitespace-nowrap rounded-lg border border-slate-200 px-4 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50">{t("goApp")}</a>
            </div>
          )}
          {error && !details && !refused && (
            <div className="px-6 py-10 text-center">
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("errorTitle")}</p>
              <p className="mt-2 text-[14px] text-slate-500">{error}</p>
              <a href="/dashboard" className="mt-5 inline-block whitespace-nowrap rounded-lg border border-slate-200 px-4 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50">{t("goApp")}</a>
            </div>
          )}
          {details && (
            <>
              <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#e2f3ef] to-[#c7ece3] text-[#0f766e]">
                  {details.client.logo_uri
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={details.client.logo_uri} alt="" className="h-7 w-7 object-contain" />
                    : <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM5 15l.7 1.6 1.6.7-1.6.7L5 19.6l-.7-1.6-1.6-.7 1.6-.7z" /></svg>}
                </span>
                <div className="min-w-0">
                  <h1 className="text-[17px] font-semibold leading-snug text-[#0b1f3a]">{t("title", { app })}</h1>
                  <p className="truncate text-[13px] text-slate-500">{t("as", { email: details.user.email })}</p>
                  <p className="truncate text-[12.5px] text-slate-400">{t("from", { host: k?.host ?? "" })}</p>
                </div>
              </div>
              <div className="space-y-4 px-6 py-5">
                <div>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-400">{t("canTitle")}</p>
                  <ul className="space-y-2">
                    {can.map((x) => (
                      <li key={x} className="flex gap-2.5 text-[14px] leading-snug text-slate-700">
                        <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-400">{t("neverTitle")}</p>
                  <ul className="space-y-2">
                    {never.map((x) => (
                      <li key={x} className="flex gap-2.5 text-[14px] leading-snug text-slate-700">
                        <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M5 15 15 5" /></svg>
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
                <p className="rounded-xl bg-[#f6f8f9] px-3.5 py-3 text-[12.5px] leading-snug text-slate-500">{t("revoke")}</p>
                {error && <p className="text-[13px] text-red-600">{error}</p>}
              </div>
              <div className="flex gap-3 border-t border-slate-100 px-6 py-4">
                <button type="button" onClick={() => decide(false)} disabled={Boolean(busy)}
                  className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 py-2.5 text-[15px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60">
                  {busy === "deny" ? t("wait") : t("deny")}
                </button>
                <button type="button" onClick={() => decide(true)} disabled={Boolean(busy)}
                  className="flex-1 whitespace-nowrap rounded-lg bg-[#0f766e] py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-60">
                  {busy === "allow" ? t("wait") : t("allow")}
                </button>
              </div>
            </>
          )}
        </section>
        <div className="mt-4 flex items-center justify-between px-1 text-[12px] text-slate-400">
          {details ? <button type="button" onClick={switchAccount} disabled={Boolean(busy)} className="hover:text-slate-600 hover:underline">{t("switch")}</button> : <span />}
          <span>{t("version", { v: APP_VERSION })}</span>
        </div>
      </div>
    </main>
  );
}

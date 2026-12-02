"use client";

import { useState } from "react";

type Notice = { id: string; title: string; body: string; tone: string };

// Paso 6.26: avisos que manda BrightPro (superusuario). Salen arriba hasta que el usuario los cierra.
export default function NoticeBar({ notices }: { notices: Notice[] }) {
  const [list, setList] = useState(notices);
  if (!list.length) return null;
  function close(id: string) {
    setList((l) => l.filter((n) => n.id !== id));
    fetch("/api/notices/dismiss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
  }
  const tone = (t: string) => t === "warning" ? "border-amber-200 bg-amber-50 text-amber-900" : t === "success" ? "border-[#bfe6dc] bg-[#f3fbf8] text-[#0b4f49]" : "border-[#d6e4ff] bg-[#f5f8ff] text-[#1e3a8a]";
  return (
    <div className="space-y-2 px-3 pt-3 sm:px-6">
      {list.map((n) => (
        <div key={n.id} className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${tone(n.tone)}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></svg>
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold">{n.title}</p>
            <p className="mt-0.5 whitespace-pre-line text-[14px] opacity-90">{n.body}</p>
          </div>
          <button type="button" onClick={() => close(n.id)} aria-label="Close" className="rounded-lg p-1 opacity-60 hover:bg-white/60 hover:opacity-100">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      ))}
    </div>
  );
}

import { permitNote } from "@/lib/sales";
import { PdfSettings, SalesDoc, SalesLine, Status, addressLines, balanceOf, discountSummary, num2, pdfOf, taxRows } from "@/lib/sales";
import { cardView, cashDiscountLabel } from "@/lib/card-price";
import { depositAmount } from "@/lib/templates";
import { DocLang, docDateTime, docMeta, docRibbon, docTitle, docTx, metaIcon } from "@/lib/doc-lang";
import { panelColors } from "@/lib/doc-icons";
import { TPL_ICONS, detailOf, tplOf } from "@/lib/pdf-templates";
import { ART_FOOT, ART_W, Shape, artColor, artOf } from "@/lib/pdf-art";
import { Ribbon } from "@/components/sales/SalesBits";
import { isSnap, progressView, remainingText } from "@/lib/progress-invoice";
import { scheduleView } from "@/lib/staged-quote";
import { coView, isChangeOrder } from "@/lib/change-orders";

// Paso C.5: orden de cambio — qué cambia, etapa, lo que escogió el cliente, opciones A/B/C y cómo se cobra
function CoBlock({ co, lang }: { co: unknown; lang: DocLang }) {
  const v = coView(co, lang);
  if (!v) return null;
  return (
    <div className="mt-8 break-inside-avoid">
      <p className="mb-2 text-[0.75em] font-semibold tracking-[0.06em] text-[#5b6b80]">{v.title}{v.name ? ` · ${v.name}` : ""}</p>
      {v.stage && <p className="text-[0.9em] font-semibold text-[#0b1f3a]">{v.stage}</p>}
      {v.description && <p className="mt-1 whitespace-pre-line text-[#34465c]">{v.description}</p>}
      {v.details.length > 0 && (
        <div className="mt-3 grid gap-x-6 gap-y-1 sm:max-w-[560px] sm:grid-cols-2">
          {v.details.map((d) => <div key={d.id} className="flex justify-between gap-3 border-t border-[#edf1f3] py-1.5"><span className="text-[#5b6b80]">{d.label}</span><b className="text-right text-[#0b1f3a]">{d.value}</b></div>)}
        </div>
      )}
      {v.options.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[0.85em] font-semibold text-[#5b6b80]">{v.T.options}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {v.options.map((o) => (
              <div key={o.id} className="rounded-lg border px-3 py-2" style={{ borderColor: o.on ? "#14a39a" : "#e3e9ec", borderWidth: o.on ? 2 : 1 }}>
                <div className="flex items-baseline justify-between gap-2"><b className="text-[#0b1f3a]">{o.letter} · {o.title}</b>{o.on && <span className="text-[0.75em] font-bold text-[#0f766e]">{v.T.chosen}</span>}</div>
                {o.desc && <p className="text-[0.85em] text-[#5b6b80]">{o.desc}</p>}
                <b className="tabular-nums text-[#0b1f3a]">${num2(o.price)}</b>
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-[0.85em] text-[#5b6b80]">{v.T.pick}</p>
        </div>
      )}
      <ul className="mt-3 space-y-0.5 text-[0.85em] text-[#5b6b80]">{v.notes.map((n, i) => <li key={i}>• {n}</li>)}</ul>
    </div>
  );
}

// Paso C.4: calendario de pagos de la cotización por etapas (pantalla 5 del diseño)
function ScheduleBlock({ staged, total, lang }: { staged: unknown; total: number; lang: DocLang }) {
  const v = scheduleView(staged, total, lang);
  if (!v) return null;
  return (
    <div className="mt-8 break-inside-avoid">
      <p className="mb-2 text-[0.75em] font-semibold tracking-[0.06em] text-[#5b6b80]">{v.title}</p>
      <div className="sm:max-w-[560px]">
        {v.rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[3.2em_minmax(0,1fr)_auto] gap-3 border-t border-[#edf1f3] py-1.5">
            <b className="text-[#0b1f3a]">{r.pct}</b><span className="text-[#34465c]">{r.when}</span><b className="tabular-nums text-[#0b1f3a]">${num2(r.amount)}</b>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[0.85em] leading-relaxed text-[#5b6b80]">{v.foot}</p>
    </div>
  );
}

// Paso C.3: bloque "Project progress" de la factura de avance (pantalla 6 del diseño)
function ProgressBlock({ snap, lang, amount }: { snap: unknown; lang: DocLang; amount: number }) {
  if (!isSnap(snap)) return null;
  const v = progressView(snap, lang, amount);
  const DOT = { paid: { bg: "#059669", bd: "#059669", tc: "#0b1f3a", sc: "#047857" }, now: { bg: "#0f766e", bd: "#0f766e", tc: "#0b1f3a", sc: "#0f766e" }, wait: { bg: "#fff", bd: "#cbd5e1", tc: "#7a8899", sc: "#7a8899" } };
  const BOX = { done: { bg: "#059669", bd: "#059669", c: "#0b1f3a" }, run: { bg: "#e9f7f4", bd: "#14a39a", c: "#0b1f3a" }, wait: { bg: "#fff", bd: "#cbd5e1", c: "#7a8899" } };
  const ln = "flex justify-between border-t border-[#edf1f3] py-1.5";
  const rem = remainingText(v, (n) => `$${num2(n)}`);
  return (
    <div className="mt-8 break-inside-avoid">
      <p className="mb-2 text-[0.75em] font-semibold tracking-[0.06em] text-[#5b6b80]">{v.title}</p>
      <div className="flex flex-col">
        {v.steps.map((g) => {
          const d = DOT[g.state];
          return (
            <div key={g.key} className="grid grid-cols-[26px_minmax(0,1fr)] gap-3">
              <div className="flex flex-col items-center">
                <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-extrabold text-white" style={{ background: d.bg, borderColor: d.bd }}>
                  {g.state === "paid" ? <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg> : g.state === "now" ? g.n : ""}
                </span>
                {!g.last && <span className="min-h-[12px] w-[2px] flex-1" style={{ background: g.state === "paid" ? "#059669" : "#e3e9ec" }} />}
              </div>
              <div className="pb-3.5">
                <div className="flex items-baseline justify-between gap-3"><b style={{ color: d.tc }}>{g.title}</b><span className="font-bold tabular-nums" style={{ color: d.tc }}>${num2(g.amount)}</span></div>
                <div className="mb-1 text-[0.85em] font-semibold" style={{ color: d.sc }}>{g.status}</div>
                <div className="flex flex-col gap-1">
                  {g.stages.map((x, i) => {
                    const b = BOX[x.state];
                    return (
                      <div key={i} className="flex items-center gap-2 text-[0.88em]" style={{ color: b.c }}>
                        <span className="inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px]" style={{ background: b.bg, borderColor: b.bd }}>
                          {x.state === "done" && <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                        </span>
                        <span><b>{x.label}</b> {x.name} {x.note && <span className="text-[#7a8899]">{x.note}</span>}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 grid gap-6 sm:grid-cols-2">
        <div className="text-[0.92em]">
          <p className="mb-1 text-[0.82em] font-semibold tracking-[0.06em] text-[#5b6b80]">{v.T.summary}</p>
          <div className={ln}><span>{v.T.original}</span><span className="tabular-nums">${num2(snap.contract)}</span></div>
          {snap.change_orders !== 0 && <div className={ln}><span>{v.T.co}</span><span className="tabular-nums">+${num2(snap.change_orders)}</span></div>}
          {snap.change_orders !== 0 && <div className={ln}><b>{v.T.revised}</b><b className="tabular-nums">${num2(v.revised)}</b></div>}
          <div className={ln}><span>{v.T.prev}</span><span className="tabular-nums">−${num2(v.prev)}</span></div>
          <div className={ln}><span>{v.T.thisLine}</span><span className="tabular-nums">−${num2(amount)}</span></div>
          <div className="flex justify-between border-t border-[#0b1f3a] py-1.5 text-[#0b1f3a]"><b>{v.T.after}</b><b className="tabular-nums">${num2(v.after)}</b></div>
        </div>
        {rem && <p className="self-end text-[0.85em] leading-relaxed text-[#34465c]">{rem}</p>}
      </div>
    </div>
  );
}

// Ícono sólido, del color de la plantilla y sin fondo (plantillas ✦)
function Solid({ d, color, className }: { d: string; color: string; className: string }) {
  return <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill={color} aria-hidden="true"><path d={d} /></svg>;
}
function TI({ d, accent }: { d: string; accent: string }) {
  return (
    <span className="mr-1.5 inline-flex h-[1.4em] w-[1.2em] shrink-0 items-center justify-center align-middle" style={{ color: accent }}>
      <svg viewBox="0 0 24 24" className="h-[1.15em] w-[1.15em]" fill="currentColor"><path d={d} /></svg>
    </span>
  );
}

export type PaperVariant = "full" | "delivery" | "packing";
export type PaperPrefs = {
  logo_url: string | null; org_info: { address?: string; phone?: string; email?: string; website?: string };
  quote_settings?: { hide_zero_lines?: boolean }; invoice_settings?: { hide_zero_lines?: boolean }; pdf_settings?: PdfSettings; white_label?: boolean;
};

// Paso P.2: dibujo SVG de la plantilla (los mismos trazos que el PDF)
function ArtSvg({ shapes, h, accent, detail, className, fit }: { shapes: Shape[]; h: number; accent: string; detail: string | null; className: string; fit: string }) {
  return (
    <svg viewBox={`0 0 ${ART_W} ${h}`} preserveAspectRatio={fit} aria-hidden className={`pointer-events-none absolute ${className}`}>
      {shapes.map((q, i) => <path key={i} d={q.d} fill={q.w ? "none" : artColor(q, accent, detail)} stroke={q.w ? artColor(q, accent, detail) : "none"} strokeWidth={q.w ?? 0} opacity={q.o ?? 1} />)}
    </svg>
  );
}

// El documento como se ve en "PDF" (mismo diseño que el PDF real), en cualquiera de las 30 plantillas.
// Paso 6.2d: `lang` = idioma del CLIENTE (Customer Language), no el de quien usa BrightPro.
export default function DocPaper({ doc: docIn, lines: linesIn, prefs, companyName, status, variant = "full", ribbon = true, compact = false, stack = true, lang = "en", cardPct = 0, tz }: {
  tz?: string; // zona de la compañía para la fecha de la firma
  doc: SalesDoc; lines: SalesLine[]; prefs: PaperPrefs; companyName: string; status?: Status; variant?: PaperVariant; ribbon?: boolean; compact?: boolean; lang?: DocLang;
  stack?: boolean; // en el celular, los artículos se ven en renglones (sin deslizar de lado)
  cardPct?: number; // Paso 10d: el cliente ve el precio normal (con tarjeta) y el descuento si pagó en efectivo
}) {
  const { doc, lines } = cardView(docIn, linesIn, cardPct);
  const s = pdfOf(prefs.pdf_settings);
  const tp = tplOf(s.template);
  const A = s.accent;
  // Paso P.5: segundo color y los cuadros de color de "Signature"
  const detail = detailOf(s.template) && /^#[0-9a-f]{6}$/i.test(s.accent2) ? s.accent2 : null;
  const panel = tp.header === "panel";
  const pc = panelColors(A, detail ?? detailOf(s.template) ?? A, tp.light);
  const isQuote = doc.kind === "quote";
  const priced = variant === "full";
  const hideZero = isQuote ? prefs.quote_settings?.hide_zero_lines : prefs.invoice_settings?.hide_zero_lines;
  const rows = lines.filter((l) => !(priced && hideZero && Number(l.amount) === 0));
  const L = docTx(lang);
  const title = isChangeOrder(doc) && variant === "full" ? (lang === "es" ? "ORDEN DE CAMBIO" : "CHANGE ORDER") : docTitle(lang, doc.kind, variant);
  const org = prefs.org_info ?? {};
  const bill = addressLines(doc.billing_address);
  const site = addressLines(doc.site_address);
  // Paso 6.10: depósito pedido (cotización) y depósito aplicado (factura final)
  const depAmt = isQuote ? depositAmount(Number(doc.total), doc.deposit_type, doc.deposit_value) : 0;
  const depApplied = isQuote ? 0 : Math.min(Number(doc.amount_paid) || 0, Number(doc.deposit_applied) || 0);
  const disc = discountSummary(doc, lines);
  const showRibbon = Boolean(ribbon && status && priced);
  const signed = Boolean(doc.signed_name && doc.signed_at);
  const pad = s.margin === "narrow" ? "px-5 sm:px-8" : s.margin === "wide" ? "px-7 sm:px-16" : "px-6 sm:px-11";
  const padY = s.margin === "narrow" ? "pb-8" : s.margin === "wide" ? "pb-14" : "pb-11";
  // Con cinta, el contenido baja para que la cinta nunca tape el logo (como Zoho)
  const top = tp.header === "band" || (tp.art && artOf(tp.art).mode === "band") ? "" : showRibbon ? "pt-20 sm:pt-24" : s.margin === "wide" ? "pt-14" : "pt-10";
  const size = s.font_size === "small" ? "text-[12px]" : s.font_size === "large" ? "text-[14px]" : "text-[13px]";
  const fontCls = tp.font === "serif" ? "font-serif" : tp.font === "mono" ? "font-mono" : "";
  const logoH = s.logo_size === "small" ? "max-h-24" : s.logo_size === "large" ? "max-h-60" : "max-h-40";
  const showPowered = !prefs.white_label || s.show_powered;
  const meta = docMeta(lang, doc);
  const metaIc = (k: string) => TPL_ICONS[metaIcon(lang, k)];
  const discLabel = doc.coupon_code ? `${L.discount} (${doc.coupon_code})` : doc.discount_type === "percent" && Number(doc.discount_value) && !disc.itemDisc ? `${L.discount} (${+doc.discount_value}%)` : L.discount;
  const titleCls = `${tp.titleWeight === "bold" ? "font-bold" : "font-light"} tracking-wide ${tp.receipt ? "text-[22px]" : "text-[28px] sm:text-[34px]"}`;

  const logo = prefs.logo_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={prefs.logo_url} alt={companyName} style={s.logo_px > 0 ? { maxHeight: s.logo_px, maxWidth: Math.max(320, s.logo_px * 2.2) } : undefined}
      className={`mb-3 ${s.logo_px > 0 ? "" : `${tp.art && s.logo_size !== "large" ? "max-h-28" : logoH} ${tp.art ? "max-w-[280px]" : "max-w-[320px]"}`} object-contain ${tp.header === "centered" ? "mx-auto" : tp.header === "reversed" ? "sm:ml-auto" : ""}`} />
  ) : null;
  const art0 = tp.art ? artOf(tp.art).mode : null;
  const ic = (d: string) => (tp.icons ? <TI d={d} accent={A} /> : null);
  const orgLine = (d: string, v?: string) => (v ? <p className={tp.icons ? "mt-1 flex items-start" : ""}>{ic(d)}<span className="whitespace-pre-line">{v}</span></p> : null);
  const orgBlock = (
    <>
      {tp.header !== "band" && art0 !== "band" && <p className="text-[1.08em] font-semibold text-[#0b1f3a]">{companyName}</p>}
      {s.show_org_address && <>
        {orgLine(TPL_ICONS.pin, org.address)}{orgLine(TPL_ICONS.phone, org.phone)}{orgLine(TPL_ICONS.mail, org.email)}{orgLine(TPL_ICONS.globe, org.website)}
      </>}
    </>
  );
  const balance = !isQuote && priced && (
    <div className="mt-3"><p className="text-[0.9em] font-semibold text-slate-500">{ic(TPL_ICONS.wallet)}{L.balanceDue}</p><p className="text-[1.35em] font-semibold text-[#0b1f3a]">${num2(balanceOf(doc))}</p></div>
  );
  const titleBlock = (align: string) => (
    <div className={align}>
      <p className={titleCls} style={{ color: tp.header === "split" ? A : "#0b1f3a" }}>{title}</p>
      <p className="font-semibold text-[#0b1f3a]"># {doc.number}</p>
      {balance}
    </div>
  );

  const art = tp.art ? artOf(tp.art) : null;
  let header: React.ReactNode;
  if (panel) {
    const line = (d: string, v?: string) => (v ? <p className="flex items-start gap-2 py-[2px] text-[0.92em]"><Solid d={d} color={pc.detail} className="mt-[0.25em] h-[1em] w-[1em]" /><span className="min-w-0 whitespace-pre-line break-words">{v}</span></p> : null);
    header = (
      <div className={pad}>
        <div className="flex min-h-[112px] flex-col bg-[#f9fafb] sm:flex-row print:flex-row">
          <div className="flex items-center justify-center px-4 py-4 sm:w-[33%] print:w-[33%]">
            {prefs.logo_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={prefs.logo_url} alt={companyName} className="max-h-24 max-w-full object-contain" />
              : <p className="text-center text-[1.5em] font-bold leading-tight" style={{ color: pc.detail }}>{companyName}</p>}
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center border-slate-200 px-4 py-3 sm:my-4 sm:border-l sm:py-0 print:border-l">
            {prefs.logo_url && <p className="font-semibold text-[#0b1f3a]">{companyName}</p>}
            {s.show_org_address && <>{line(TPL_ICONS.pin, org.address)}{line(TPL_ICONS.phone, org.phone)}{line(TPL_ICONS.mail, org.email)}{line(TPL_ICONS.globe, org.website)}</>}
          </div>
          <div className="flex flex-col items-center justify-center px-4 py-5 text-center sm:w-[36%] print:w-[36%]" style={{ background: pc.bg }}>
            <p className={`${title.length > 11 ? "text-[22px]" : title.length > 8 ? "text-[27px]" : "text-[34px]"} font-bold leading-tight`} style={{ color: pc.ink }}>{title}</p>
            <p className="mt-1 text-[1.25em] font-bold" style={{ color: pc.pop }}># {doc.number}</p>
          </div>
        </div>
      </div>
    );
  } else if (art && art.mode === "band") {
    header = (
      <>
        <div className={`relative flex min-h-[8.75rem] items-start justify-between gap-4 pt-7 text-white sm:min-h-0 ${showRibbon ? "pl-24 pr-6 sm:pr-11" : pad}`} style={{ paddingBottom: 0, height: `${Math.round(art.h * 1.34)}px` }}>
          <ArtSvg shapes={art.top} h={art.h} accent={A} detail={detail} className="inset-0 h-full w-full" fit="xMaxYMax slice" />
          <p className="relative mt-1 line-clamp-2 min-w-0 text-[17px] font-bold leading-tight sm:text-[23px]">{companyName}</p>
          <div className="relative shrink-0 text-right"><p className={`${titleCls} !text-[22px] leading-none sm:!text-[29px]`}>{title}</p><p className="mt-1.5 opacity-90"># {doc.number}</p></div>
        </div>
        <div className={`${pad} mt-4 flex flex-col-reverse gap-4 sm:flex-row sm:justify-between`}>
          <div className="min-w-0">{logo}{orgBlock}</div>
          <div className="sm:text-right">{balance}</div>
        </div>
      </>
    );
  } else if (tp.header === "band") {
    header = (
      <>
        <div className={`flex items-end justify-between gap-4 py-7 text-white ${showRibbon ? "pl-24 pr-6 sm:pr-11" : pad}`} style={{ background: A }}>
          <p className="text-[18px] font-semibold">{companyName}</p>
          <div className="text-right"><p className={`${titleCls} leading-none`}>{title}</p><p className="mt-1 opacity-90"># {doc.number}</p></div>
        </div>
        <div className={`${pad} mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:justify-between`}>
          <div className="min-w-0">{logo}{orgBlock}</div>
          <div className="sm:text-right">{balance}</div>
        </div>
      </>
    );
  } else if (tp.header === "centered") {
    header = <div className={`${pad} text-center`}>{logo}{orgBlock}<div className="mt-5">{titleBlock("text-center")}</div></div>;
  } else if (tp.header === "reversed") {
    header = <div className={`${pad} flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between`}>{titleBlock("text-left")}<div className="min-w-0 sm:text-right">{logo}{orgBlock}</div></div>;
  } else {
    header = (
      <div className={`${pad} flex flex-col-reverse gap-6 sm:flex-row sm:items-start sm:justify-between`}>
        <div className="min-w-0">{logo}{orgBlock}</div>
        {titleBlock("text-left sm:text-right")}
      </div>
    );
  }

  const th: React.CSSProperties = tp.table === "dark" || tp.table === "accent" ? { background: A, color: "#fff" }
    : tp.table === "light" ? { background: `${A}1f`, color: "#0b1f3a" }
      : tp.table === "grid" ? { background: "#f1f5f9", color: "#0b1f3a" } : { color: "#0b1f3a", borderBottom: `2px solid ${A}` };
  const rl = tp.round ? "first:rounded-l-lg last:rounded-r-lg" : "";
  const cellB = tp.table === "grid" ? "border border-slate-300" : "";
  const finalStyle: React.CSSProperties | undefined = tp.totals === "accent" ? { background: A, color: "#fff" } : tp.totals === "shade" || tp.totals === "box" ? { background: "#f5f4f3" } : undefined;
  // Esquinas redondas: el fondo va en las celdas (un <tr> no se puede redondear)
  const fin = tp.round && finalStyle ? ({ color: finalStyle.color, "--fin": finalStyle.background } as React.CSSProperties) : finalStyle;
  const pBig = "text-[1.25em] [&>td:last-child]:!text-[var(--pop)]", pVar = { "--pop": pc.pop } as React.CSSProperties;
  const fl = tp.round ? "rounded-l-lg bg-[var(--fin)]" : "", fr = tp.round ? "rounded-r-lg bg-[var(--fin)]" : "";

  // Paso P.5 "Signature": encabezado de cliente, franja de fechas, tabla con columnas propias, totales y pie de color
  const pHead = (d: string, label: string) => <p className="mb-1 flex items-center gap-2 font-bold uppercase" style={{ color: pc.main }}><Solid d={d} color={pc.main} className="h-[1.45em] w-[1.45em]" />{label}</p>;
  const pTop = panel && (
    <>
      <div className="mt-7 grid gap-6 sm:grid-cols-2 sm:gap-0 print:grid-cols-2">
        <div className="min-w-0 pr-5">{pHead(TPL_ICONS.user, L.billTo)}
          <div className="pl-[1.95em]"><p className="font-semibold text-[#0b1f3a]">{doc.customer_name}</p>{bill.map((l, i) => <p key={i}>{l}</p>)}</div></div>
        {site.length > 0 && <div className="min-w-0 border-slate-200 sm:border-l sm:pl-5">{pHead(TPL_ICONS.pin, doc.site_address?.label ? `${L.jobSite} · ${doc.site_address.label}` : L.jobSiteShip)}
          <div className="pl-[1.95em]">{site.map((l, i) => <p key={i}>{l}</p>)}</div></div>}
      </div>
      <div className="mt-6 flex items-center justify-between gap-4 bg-[#f9fafb] px-4 py-3">
        <table><tbody>{meta.map(([k, v]) => <tr key={k}><td className="whitespace-nowrap py-0.5 pr-3 text-right text-slate-500">{k}:</td><td className="py-0.5 font-semibold" style={{ color: pc.main }}>{v}</td></tr>)}</tbody></table>
        {priced && <div className="text-right"><p className="text-[0.92em] font-semibold text-slate-500">{isQuote ? L.total : L.balanceDue}</p><p className="text-[1.7em] font-bold leading-tight tabular-nums" style={{ color: pc.main }}>${num2(isQuote ? Number(doc.total) : balanceOf(doc))}</p></div>}
      </div>
    </>
  );
  const lb = panel ? "font-bold uppercase" : "text-slate-500", lbC = panel ? { color: pc.main } : undefined;
  const pc1 = "border-l border-slate-200 first:border-l-0";
  const pTable = panel && (
    <table className="w-full min-w-[560px] border-collapse border border-slate-200">
      <thead><tr className="text-left text-[0.95em]" style={{ background: pc.bg, color: pc.ink }}>
        <th className="w-9 py-2 text-center font-bold">#</th><th className="w-[24%] px-2.5 font-bold">{L.item}</th><th className="px-2.5 font-bold">{L.description}</th>
        <th className="w-14 text-center font-bold">{L.qty}</th>{priced && <><th className="w-24 px-2.5 text-right font-bold">{L.rate}</th><th className="w-24 px-2.5 text-right font-bold">{L.amount}</th></>}
        {variant === "packing" && <th className="w-20 text-center font-bold">{L.packed}</th>}</tr></thead>
      <tbody>
        {rows.map((l, i) => (
          <tr key={l.id ?? i} className={`border-b border-slate-200 align-top ${i % 2 ? "bg-[#f9fafb]" : ""}`}>
            <td className={`py-2.5 text-center text-slate-500 ${pc1}`}>{i + 1}</td><td className={`px-2.5 py-2.5 font-semibold text-[#0b1f3a] ${pc1}`}>{l.name}</td>
            <td className={`whitespace-pre-line px-2.5 py-2.5 text-slate-500 ${pc1}`}>{l.description}</td>
            <td className={`py-2.5 text-center font-semibold tabular-nums ${pc1}`} style={{ color: pc.detail }}>{num2(l.quantity)}{l.unit ? <span className="block text-[0.82em] font-normal text-slate-400">{l.unit}</span> : null}</td>
            {priced && <><td className={`px-2.5 py-2.5 text-right tabular-nums ${pc1}`}>{num2(l.rate)}</td><td className={`px-2.5 py-2.5 text-right font-semibold tabular-nums text-[#0b1f3a] ${pc1}`}>{num2((Number(l.quantity) || 0) * (Number(l.rate) || 0))}</td></>}
            {variant === "packing" && <td className={`py-2.5 text-center ${pc1}`}><span className="inline-block h-4 w-4 rounded border border-slate-400" /></td>}
          </tr>
        ))}
        {Array.from({ length: Math.max(0, 5 - rows.length) }, (_, i) => <tr key={`e${i}`} className={`h-9 border-b border-slate-200 ${(rows.length + i) % 2 ? "bg-[#f9fafb]" : ""}`}>{Array.from({ length: priced ? 6 : variant === "packing" ? 5 : 4 }, (_, k) => <td key={k} className={pc1} />)}</tr>)}
      </tbody>
    </table>
  );
  const notesIn = panel && priced && Boolean(doc.notes) && (doc.notes ?? "").length <= 230 && (doc.notes ?? "").split("\n").length <= 4;
  const pFoot = panel && (
    <div className="mt-10">
      <div className="flex items-center justify-between gap-5 px-4 py-2.5 font-semibold" style={{ background: pc.bg, color: pc.ink }}>
        <span className="flex shrink-0 items-center gap-2.5">{(org.phone || org.email || org.website) && <Solid d={org.phone ? TPL_ICONS.phone : org.email ? TPL_ICONS.mail : TPL_ICONS.globe} color={pc.ink} className="h-[1.3em] w-[1.3em]" />}{org.phone || org.email || org.website || companyName}</span>
        <span className="min-w-0 text-right text-[0.92em] leading-snug">{s.footer_text || (org.phone ? org.website || companyName : "")}</span>
      </div>
      {(showPowered || (prefs.white_label && s.footer_logo && prefs.logo_url)) && <div className="mt-2 flex items-center gap-4 font-sans text-[11px] text-slate-400">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {prefs.white_label && s.footer_logo && prefs.logo_url && <img src={prefs.logo_url} alt="" className="h-5 max-w-[110px] object-contain" />}
        {showPowered && <span className="flex items-center gap-1.5">{L.poweredBy} <b className="text-[13px] text-[#0b1f3a]">Bright<span className="text-[#e8713a]">Pro</span></b></span>}
      </div>}
    </div>
  );

  return (
    <div className={`bp-paper relative mx-auto w-full ${tp.receipt ? "max-w-[460px]" : compact ? "max-w-[740px]" : "max-w-[820px]"} bg-white ${size} ${fontCls} leading-relaxed text-slate-700 shadow-[0_2px_16px_rgba(15,40,60,0.08)] print:max-w-none print:shadow-none ${tp.border ? "border-2 border-slate-300" : "border border-slate-200"}`}>
      {showRibbon && <Ribbon label={docRibbon(lang, status!)} tone={status!.tone} status={status} />}
      {art?.mode === "corner" && <ArtSvg shapes={art.top} h={art.h} accent={A} detail={detail} className="inset-x-0 top-0 w-full" fit="xMaxYMin meet" />}
      {art?.frame && <><span className="pointer-events-none absolute inset-[26px] border-[1.5px]" style={{ borderColor: A }} /><span className="pointer-events-none absolute inset-[32px] border" style={{ borderColor: A, opacity: 0.6 }} /></>}
      {art && Boolean(art.bottom?.length) && <ArtSvg shapes={art.bottom!} h={ART_FOOT} accent={A} detail={detail} className="inset-x-0 bottom-0 w-full" fit="xMidYMax meet" />}
      <div style={art?.mode === "corner" ? { paddingTop: Math.round((30 + (art.drop ?? 0)) * 1.34) } : undefined} className={`relative ${top} ${padY} ${signed ? "flex min-h-[1040px] flex-col" : ""}`}>
        {header}
        {tp.header === "split" && <div className={`${pad} mt-6`}><div className="h-1 rounded-full" style={{ background: A }} /></div>}
        <div className={`${pad} ${signed ? "flex flex-1 flex-col" : ""}`}>
          {tp.meta === "row" && meta.length > 0 && (
            <div className="mt-6 grid grid-cols-2 border border-slate-200 sm:grid-cols-4">
              {meta.slice(0, 4).map(([k, v]) => <div key={k} className="border-slate-200 px-3 py-2 [&:not(:last-child)]:border-r"><p className="text-[0.85em] text-slate-500">{ic(metaIc(k))}{k}</p><p className="text-[#0b1f3a]">{v}</p></div>)}
            </div>
          )}
          {pTop}
          {!panel && <div className={`mt-8 grid gap-6 ${tp.receipt ? "" : "sm:grid-cols-[minmax(0,1fr)_auto]"}`}>
            <div className={`grid gap-6 ${tp.receipt ? "" : "sm:grid-cols-2"}`}>
              <div className="min-w-0">
                <p className="text-slate-500">{ic(TPL_ICONS.user)}{L.billTo}</p>
                <p className="font-semibold" style={{ color: tp.id === "standard" ? "#0f766e" : A }}>{doc.customer_name}</p>
                {bill.map((l, i) => <p key={i}>{l}</p>)}
              </div>
              {site.length > 0 && (
                <div className="min-w-0">
                  <p className="text-slate-500">{ic(TPL_ICONS.pin)}{doc.site_address?.label ? `${L.jobSite} · ${doc.site_address.label}` : L.jobSiteShip}</p>
                  {site.map((l, i) => <p key={i}>{l}</p>)}
                </div>
              )}
            </div>
            {tp.meta === "right" && meta.length > 0 && (
              <table className="self-end">
                <tbody>{meta.map(([k, v]) => <tr key={k}><td className="py-0.5 pr-6 text-slate-500 sm:text-right">{ic(metaIc(k))}{k} :</td><td className="py-0.5 text-right text-[#0b1f3a]">{v}</td></tr>)}</tbody>
              </table>
            )}
          </div>}

          {doc.subject && <p className="mt-6"><span className="text-slate-500">{L.subject} :</span><br /><span className="text-[#0b1f3a]">{doc.subject}</span></p>}

          {stack && (
            <div className="mt-6 sm:hidden print:hidden">
              <div className="flex justify-between rounded-t-md px-3 py-2 text-[0.92em] font-medium" style={panel ? { background: pc.bg, color: pc.ink } : th}><span>{L.items}</span>{priced && <span>{L.amount}</span>}</div>
              {rows.length === 0 && <p className="px-3 py-6 text-center text-slate-400">{L.noItems}</p>}
              {rows.map((l, i) => (
                <div key={l.id ?? i} className="flex items-start justify-between gap-3 border-b border-slate-200 px-3 py-3">
                  <div className="min-w-0">
                    <p className="text-[#0b1f3a]">{i + 1}. {l.name}</p>
                    {l.description && <p className="whitespace-pre-line text-[0.92em] text-slate-500">{l.description}</p>}
                    <p className="mt-1 text-[0.92em] text-slate-500 tabular-nums">{num2(l.quantity)}{l.unit ? ` ${l.unit}` : ""}{priced ? ` × ${num2(l.rate)}` : ""}</p>
                  </div>
                  {priced && <p className="shrink-0 font-medium tabular-nums text-[#0b1f3a]">{num2((Number(l.quantity) || 0) * (Number(l.rate) || 0))}</p>}
                  {variant === "packing" && <span className="mt-1 inline-block h-4 w-4 shrink-0 rounded border border-slate-400" />}
                </div>
              ))}
            </div>
          )}
          <div className={`mt-6 overflow-x-auto ${stack ? "hidden sm:block print:block" : ""}`}>
            {pTable}
            {!panel && <table className={`w-full border-collapse ${tp.receipt ? "" : "min-w-[460px]"}`}>
              <thead>
                <tr className={`text-left text-[0.92em] ${tp.round ? "[&>th]:bg-[var(--th)]" : ""}`} style={tp.round ? ({ ...th, background: undefined, "--th": th.background } as React.CSSProperties) : th}>
                  {!tp.receipt && <th className={`w-10 px-3 py-2.5 text-center font-medium ${cellB} ${rl}`}>#</th>}
                  <th className={`px-3 py-2.5 font-medium ${cellB} ${rl}`}>{tp.receipt ? L.item : L.itemDesc}</th>
                  <th className={`w-16 px-3 py-2.5 text-right font-medium ${cellB} ${rl}`}>{L.qty}</th>
                  {priced && <th className={`w-24 px-3 py-2.5 text-right font-medium ${cellB} ${rl}`}>{L.rate}</th>}
                  {priced && <th className={`w-24 px-3 py-2.5 text-right font-medium ${cellB} ${rl}`}>{L.amount}</th>}
                  {variant === "packing" && <th className={`w-20 px-3 py-2.5 text-center font-medium ${cellB} ${rl}`}>{L.packed}</th>}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">{L.noItems}</td></tr>}
                {rows.map((l, i) => (
                  <tr key={l.id ?? i} className={`align-top ${cellB ? "" : "border-b border-slate-200"} ${tp.table === "accent" && i % 2 ? "bg-slate-50" : ""}`}>
                    {!tp.receipt && <td className={`px-3 py-3 text-center ${cellB}`}>{i + 1}</td>}
                    <td className={`px-3 py-3 ${cellB}`}><p className="text-[#0b1f3a]">{l.name}</p>{l.description && !tp.receipt && <p className="whitespace-pre-line text-slate-500">{l.description}</p>}</td>
                    <td className={`px-3 py-3 text-right tabular-nums ${cellB}`}>{num2(l.quantity)}{l.unit && !tp.receipt ? <span className="block text-[0.85em] text-slate-400">{l.unit}</span> : null}</td>
                    {priced && <td className={`px-3 py-3 text-right tabular-nums ${cellB}`}>{num2(l.rate)}</td>}
                    {priced && <td className={`px-3 py-3 text-right tabular-nums ${cellB}`}>{num2((Number(l.quantity) || 0) * (Number(l.rate) || 0))}</td>}
                    {variant === "packing" && <td className={`px-3 py-3 text-center ${cellB}`}><span className="inline-block h-4 w-4 rounded border border-slate-400" /></td>}
                  </tr>
                ))}
              </tbody>
            </table>}
          </div>

          {priced && (
            <div className={panel ? "flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between [&_td]:!text-[var(--ink)]" : "mt-2 flex justify-end"} style={panel ? ({ background: pc.bg, color: pc.ink, "--ink": pc.ink } as React.CSSProperties) : undefined}>
              {panel && (notesIn ? <p className="flex min-w-0 flex-1 items-center gap-3.5"><Solid d={TPL_ICONS.service} color={pc.ink} className="h-8 w-8" /><span className="whitespace-pre-line">{doc.notes}</span></p> : <span className="flex-1" />)}
              <table className={`${panel ? "shrink-0" : "w-full"} ${tp.receipt ? "" : "sm:max-w-[330px]"} ${tp.totals === "box" ? "mt-2 border border-slate-300" : ""}`}>
                <tbody>
                  <tr><td className="py-2 pr-6 text-right">{L.subTotal}</td><td className="py-2 pr-3 text-right tabular-nums">{num2(disc.gross)}</td></tr>
                  {disc.total > 0 && <tr><td className="py-1.5 pr-6 text-right">{discLabel}</td><td className="py-1.5 pr-3 text-right tabular-nums text-[#e11d48]">(-) {num2(disc.total)}</td></tr>}
                  {(doc.surcharges ?? []).map((x, i) => <tr key={`s${i}`}><td className="py-1.5 pr-6 text-right">{x.name}{x.kind === "percent" ? ` (${+x.value}%)` : ""}</td><td className="py-1.5 pr-3 text-right tabular-nums">{num2(Number(x.amount) || 0)}</td></tr>)}
                  {taxRows(doc).map((x) => <tr key={`${x.name}${x.rate}`}><td className="py-1.5 pr-6 text-right">{x.name || L.tax} ({+x.rate}%)</td><td className="py-1.5 pr-3 text-right tabular-nums">{num2(x.amount)}</td></tr>)}
                  {doc.tax_mode === "exempt" && <tr><td className="py-1.5 pr-6 text-right">{L.taxExempt}{doc.tax_cert_number && <span className="block text-[11px] text-slate-500">{L.cert(doc.tax_cert_number)}</span>}</td><td className="py-1.5 pr-3 text-right tabular-nums">{num2(0)}</td></tr>}
                  {Number(doc.shipping) !== 0 && <tr><td className="py-1.5 pr-6 text-right">{L.shipping}{doc.shipping_type === "percent" ? ` (${+Number(doc.shipping_value)}%)` : ""}</td><td className="py-1.5 pr-3 text-right tabular-nums">{num2(doc.shipping)}</td></tr>}
                  {Number(doc.adjustment) !== 0 && <tr><td className="py-1.5 pr-6 text-right">{doc.adjustment_label || L.adjustment}</td><td className="py-1.5 pr-3 text-right tabular-nums">{num2(doc.adjustment)}</td></tr>}
                  <tr className={`font-semibold text-[#0b1f3a] ${tp.totals === "plain" ? "border-t-2 border-slate-800" : ""} ${panel && isQuote && !depAmt ? pBig : ""}`} style={panel ? pVar : isQuote ? fin : undefined}>
                    <td className={`px-3 py-3 text-right ${isQuote ? fl : ""}`}>{L.total}</td><td className={`px-3 py-3 text-right tabular-nums ${isQuote ? fr : ""}`}>${num2(doc.total)}</td></tr>
                  {isQuote && depAmt > 0 && <tr><td className="py-2 pr-6 text-right">{L.depositDue(doc.deposit_type === "percent" ? `${+Number(doc.deposit_value)}%` : "")}</td><td className="py-2 pr-3 text-right font-semibold tabular-nums text-[#0b1f3a]">${num2(depAmt)}</td></tr>}
                  {isQuote && depAmt > 0 && depAmt < Number(doc.total) && <tr><td className="py-1.5 pr-6 text-right text-slate-500">{L.depositRest}</td><td className="py-1.5 pr-3 text-right tabular-nums text-slate-500">{num2(Number(doc.total) - depAmt)}</td></tr>}
                  {!isQuote && depApplied > 0 && <tr><td className="py-2 pr-6 text-right">{L.depositApplied("")}</td><td className="py-2 pr-3 text-right tabular-nums text-[#e11d48]">(-) {num2(depApplied)}</td></tr>}
                  {!isQuote && Number(doc.amount_paid) - depApplied > 0.004 && <tr><td className="py-2 pr-6 text-right">{L.paymentMade}</td><td className="py-2 pr-3 text-right tabular-nums text-[#e11d48]">(-) {num2(Number(doc.amount_paid) - depApplied)}</td></tr>}
                  {!isQuote && Number(doc.written_off) - Number(doc.cash_discount ?? 0) > 0.004 && <tr><td className="py-2 pr-6 text-right">{L.writtenOff}</td><td className="py-2 pr-3 text-right tabular-nums">(-) {num2(Number(doc.written_off) - Number(doc.cash_discount ?? 0))}</td></tr>}
                  {!isQuote && Number(doc.cash_discount ?? 0) > 0 && <tr><td className="py-2 pr-6 text-right">{cashDiscountLabel(lang)}</td><td className="py-2 pr-3 text-right tabular-nums text-[#e11d48]">(-) {num2(Number(doc.cash_discount))}</td></tr>}
                  {!isQuote && <tr className={`font-semibold text-[#0b1f3a] ${panel ? pBig : ""}`} style={panel ? pVar : fin}><td className={`px-3 py-3 text-right ${fl}`}>{L.balanceDue}</td><td className={`px-3 py-3 text-right tabular-nums ${fr}`}>${num2(balanceOf(doc))}</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {isQuote && priced && isChangeOrder(doc) && <CoBlock co={doc.change_order} lang={lang} />}
          {isQuote && priced && doc.staged != null && <ScheduleBlock staged={doc.staged} total={Number(doc.total) || 0} lang={lang} />}
          {!isQuote && priced && doc.progress != null && <ProgressBlock snap={doc.progress} lang={lang} amount={Number(doc.total) || 0} />}

          {(doc.notes || doc.terms || permitNote(doc) || (depAmt > 0 && (doc.deposit_note || doc.final_note))) && (
            <div className="mt-10 space-y-5">
              {/* Paso C.0: qué cubre el anticipo y qué cubre el pago final */}
              {depAmt > 0 && doc.deposit_note && <div><p className={lb} style={lbC}>{ic(TPL_ICONS.note)}{L.depositCovers}</p><p className="whitespace-pre-line text-[#0b1f3a]">{doc.deposit_note}</p></div>}
              {depAmt > 0 && doc.final_note && <div><p className={lb} style={lbC}>{ic(TPL_ICONS.note)}{L.finalCovers}</p><p className="whitespace-pre-line text-[#0b1f3a]">{doc.final_note}</p></div>}
              {/* Paso M.0b: permiso de la ciudad */}
              {permitNote(doc) && <div><p className={lb} style={lbC}>{ic(TPL_ICONS.shield)}{L.permitTitle}</p><p className="text-[#0b1f3a]">{L.permit[permitNote(doc)!]}</p></div>}
              {doc.notes && !notesIn && <div><p className={lb} style={lbC}>{ic(TPL_ICONS.note)}{L.notes}</p><p className="whitespace-pre-line text-[#0b1f3a]">{doc.notes}</p></div>}
              {doc.terms && <div><p className={lb} style={lbC}>{ic(panel ? TPL_ICONS.award : TPL_ICONS.shield)}{L.termsConditions}</p><p className="whitespace-pre-line text-[#0b1f3a]">{doc.terms}</p></div>}
            </div>
          )}
          {tp.receipt && priced && <p className="mt-8 text-center text-[1.1em] text-[#0b1f3a]">{L.thanks}</p>}
          {doc.signed_name && doc.signed_at && (
            <div className="mt-auto pt-12">
              <p className="font-semibold text-[#0b1f3a]">{L.signedBy}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {doc.signature_data && <img src={doc.signature_data} alt={L.signatureOf(doc.signed_name)} className="mt-2 max-h-20 max-w-[260px] object-contain" />}
              <div className="mt-1 w-64 border-t border-slate-400 pt-1 text-slate-600">{doc.signed_name} · {docDateTime(doc.signed_at, lang, tz)}</div>
            </div>
          )}
          {variant !== "full" && (
            <div className="mt-16 grid gap-10 sm:grid-cols-2">
              <div className="border-t border-slate-400 pt-2 text-slate-500">{L.receivedBy}</div>
              <div className="border-t border-slate-400 pt-2 text-slate-500">{L.date}</div>
            </div>
          )}
          {pFoot}
          {!panel && (s.footer_text || showPowered || (prefs.white_label && s.footer_logo && prefs.logo_url)) && (
            <div className="mt-12 flex items-center gap-4 border-t border-slate-200 pt-3 font-sans text-[11px] text-slate-400">
              {/* C.4f: con marca blanca la compañía puede poner su logo en el pie */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {prefs.white_label && s.footer_logo && prefs.logo_url && <img src={prefs.logo_url} alt="" className="h-6 max-w-[110px] object-contain" />}
              {s.footer_text && <span>{s.footer_text}</span>}
              {showPowered && <span className="flex items-center gap-1.5">{L.poweredBy} <b className="text-[13px] text-[#0b1f3a]">Bright<span className="text-[#e8713a]">Pro</span></b></span>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

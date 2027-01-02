import { hidesBrand } from "@/lib/white-label";
import { safeTz } from "@/lib/finance-period";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_PREFS, PdfSettings, SalesDoc, SalesLine, docStatus, money, balanceOf, nowIn, pdfOf } from "@/lib/sales";
import DocPaper from "@/components/sales/DocPaper";
import { docByToken, docUrl, pushToCompany } from "@/lib/push";
import ShareActions from "@/components/sales/ShareActions";
import { coView, isChangeOrder } from "@/lib/change-orders";
import { shareLang, treePhotosOf } from "@/lib/sales-mail";
import { docDate, docTx } from "@/lib/doc-lang";
import PayNow from "@/components/sales/PayNow";
import { cardPct, cardView } from "@/lib/card-price";
import { docCardPct } from "@/lib/stripe-sync";
import { admin } from "@/lib/push";
import { stripeReady } from "@/lib/stripe";
import { getSession as stripeSession, recordSession } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your document · Su documento", robots: { index: false, follow: false } };

type Payload = {
  doc: SalesDoc; lines: SalesLine[]; company: { name: string } | null;
  prefs: { logo_url: string | null; org_info: Record<string, string> | null; quote_settings: Record<string, unknown> | null; invoice_settings: Record<string, unknown> | null; pdf_settings: PdfSettings | null } | null;
  white_label?: boolean;
};

// Enlace público para el cliente (no necesita cuenta).
// Paso 6.2d: sale en el idioma del cliente (Customer Language); él puede cambiarlo con un toque (?lang=es / ?lang=en).
export default async function SharePage({ params, searchParams }: { params: { token: string }; searchParams?: { lang?: string; paid?: string } }) {
  const supabase = createClient();
  const before = await docByToken(params.token);
  // Paso 10.2: pagos en línea. Al regresar de Stripe (?paid=cs_…) se registra el pago aquí mismo si el aviso de Stripe aún no llega.
  const sdb = stripeReady() && before?.kind === "invoice" ? admin() : null;
  const acct = sdb && before ? (await sdb.from("stripe_accounts").select("account_id, charges_enabled, allow_partial, accept_ach, ach_ready, card_pct, offline_note").eq("company_id", before.company_id).maybeSingle()).data : null;
  let paidState: "paid" | "processing" | null = null;
  if (sdb && acct && before && searchParams?.paid?.startsWith("cs_")) {
    const cs = await stripeSession(searchParams.paid.slice(0, 200), acct.account_id).catch(() => null);
    if (cs && cs.metadata?.doc_id === before.id) {
      const r = await recordSession(sdb, cs, acct.account_id).catch(() => null);
      paidState = r === "paid" || cs.payment_status === "paid" ? "paid" : "processing";
      // Paso 10g: si el aviso de Stripe lo está registrando al mismo tiempo, se espera un momento (máx. 4 s)
      // para que la factura ya salga pagada y no con el saldo viejo
      if (paidState === "paid") {
        for (let i = 0; i < 8; i++) {
          const { data: sp } = await sdb.from("stripe_payments").select("sales_payment_id").eq("checkout_session_id", cs.id).maybeSingle();
          if (sp?.sales_payment_id) { await new Promise((ok) => setTimeout(ok, 400)); break; }
          await new Promise((ok) => setTimeout(ok, 500));
        }
      }
    }
  }
  const { data } = await supabase.rpc("public_sales_doc", { tok: params.token });
  // Primera vez que el cliente abre el enlace: te suena el teléfono
  if (before && !before.viewed_at) {
    await pushToCompany(before.company_id, { title: `👀 ${before.customer_name} is viewing your ${before.kind}`, body: `${before.kind === "quote" ? "Quote" : "Invoice"} ${before.number} was opened.`, url: docUrl(before), tag: `v-${before.id}` }).catch(() => 0);
  }
  const p = data as Payload | null;
  const lang = await shareLang(p?.doc?.customer_id, searchParams?.lang, headers().get("accept-language"), (p?.doc as { lead_id?: string | null } | undefined)?.lead_id);
  const L = docTx(lang);
  if (!p?.doc) {
    return (
      <main lang={lang} className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-6 text-center">
        <div><p className="text-xl font-semibold text-[#0b1f3a]">{L.share.unavailable}</p><p className="mt-2 text-slate-500">{L.share.unavailableText}</p></div>
      </main>
    );
  }
  const doc = { ...p.doc, emails: p.doc.emails ?? [] } as SalesDoc;
  // "Vencida" según el día de la compañía, no el del servidor (de noche ya es mañana)
  const zone = before ? (await admin()?.from("job_settings").select("timezone").eq("company_id", before.company_id).maybeSingle())?.data?.timezone : null;
  const status = docStatus(doc, nowIn(safeTz(zone)).slice(0, 10));
  const prefs = {
    logo_url: p.prefs?.logo_url ?? null, org_info: p.prefs?.org_info ?? {},
    quote_settings: { ...DEFAULT_PREFS.quote_settings, ...(p.prefs?.quote_settings ?? {}) }, invoice_settings: { ...DEFAULT_PREFS.invoice_settings, ...(p.prefs?.invoice_settings ?? {}) },
    pdf_settings: p.prefs?.pdf_settings ?? {}, white_label: Boolean(p.white_label),
  };
  const isCo = isChangeOrder(doc); // Paso C.5: la orden de cambio siempre se firma desde el enlace
  const coOpts = isCo ? coView(doc.change_order, lang === "es" ? "es" : "en")?.options ?? [] : [];
  const canRespond = doc.kind === "quote" && (prefs.quote_settings.allow_customer_respond !== false || isCo) && ["draft", "sent", "viewed"].includes(doc.status) && status.key !== "expired";
  const company = p.company?.name ?? "";
  // Paso 7.7: si con esta factura se mandó el reporte de servicio, el cliente lo abre desde aquí
  // Paso 10d: el cliente ve el precio normal; si paga sin tarjeta, ve su descuento
  const pct = sdb && acct?.charges_enabled ? await docCardPct(sdb, doc) : doc.card_pct != null ? cardPct(doc.card_pct) : 0;
  const view = cardView(doc, p.lines ?? [], pct);
  const due = doc.kind === "invoice" ? view.balance : 0;
  const canPay = Boolean(acct?.charges_enabled) && doc.kind === "invoice" && doc.status !== "void" && due > 0 && !paidState;
  const es = lang === "es";
  const reportTok = doc.kind === "invoice" ? ((await supabase.rpc("public_report_of_doc", { tok: params.token })).data as string | null) : null;
  // Paso M.4a: fotos de los árboles de la cotización (son privadas: el enlace de cada una vence en una hora)
  const pdb = doc.kind === "quote" ? admin() : null, shots = pdb ? await treePhotosOf(pdb, doc.id, p.lines ?? []) : [];
  const signed = pdb && shots.length ? (await pdb.storage.from("job-photos").createSignedUrls(shots.map((x) => x.path), 3600)).data ?? [] : [];
  return (
    <main lang={lang} className="min-h-screen bg-[#eef1f4] print:bg-white">
      <div className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-[860px] flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="flex items-center gap-3 text-[13px] text-slate-500">
              <span>{company}</span>
              <a href={`/share/${params.token}?lang=${L.share.otherLang}`} hrefLang={L.share.otherLang} className="font-medium text-[#0f766e] hover:underline">{L.share.other}</a>
            </p>
            {/* Paso 10e: título en una sola línea y la fecha chiquita debajo (en el celular no se derrama) */}
            <p className="whitespace-nowrap text-[16px] font-semibold text-[#0b1f3a] sm:text-lg">
              {isCo ? (lang === "es" ? "Orden de cambio" : "Change order") : L.noun[doc.kind]} {doc.number} · {money(doc.kind === "invoice" ? view.balance : doc.total)}
            </p>
            {doc.kind === "invoice" && doc.due_date && <p className="whitespace-nowrap text-[12.5px] text-slate-500">{L.share.due(docDate(doc.due_date, lang))}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {reportTok && (
              <a href={`/report/${reportTok}`} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-[#0f766e] transition-all hover:-translate-y-0.5 hover:border-[#0f766e]">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5M9.5 14l2 2 3.5-4" /></svg>
                <span className="sm:hidden">{lang === "es" ? "Reporte" : "Report"}</span><span className="hidden sm:inline">{lang === "es" ? "Reporte de servicio" : "Service report"}</span>
              </a>
            )}
            <ShareActions token={params.token} canRespond={canRespond} defaultName={doc.customer_name} lang={lang} options={coOpts} />
          </div>
        </div>
      </div>
      {paidState && (
        <div className="mx-auto mt-5 max-w-[860px] px-4 print:hidden">
          <div className={`flex items-start gap-3 rounded-2xl border bg-white p-4 ${paidState === "paid" ? "border-[#bfe7de]" : "border-amber-200"}`}>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${paidState === "paid" ? "bg-[#e7f6ee] text-[#16a34a]" : "bg-amber-50 text-amber-600"}`}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paidState === "paid" ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />}</svg>
            </span>
            <div>
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{paidState === "paid" ? (es ? "¡Gracias! Recibimos su pago." : "Thank you! Your payment was received.") : (es ? "Su pago con banco está en proceso." : "Your bank payment is in process.")}</p>
              <p className="mt-0.5 text-[13.5px] text-slate-500">{paidState === "paid" ? (es ? `${company} ya fue avisado y el pago quedó registrado en su factura.` : `${company} has been notified and the payment is recorded on your invoice.`) : (es ? "Los bancos tardan unos 4 días hábiles en confirmarlo. No tiene que hacer nada más." : "Banks take about 4 business days to confirm it. You don't need to do anything else.")}</p>
            </div>
          </div>
        </div>
      )}
      {canPay && (
        <div className="mx-auto mt-5 max-w-[860px] px-4 print:hidden">
          <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:p-5">
            <div>
              <p className="text-[12.5px] text-slate-500">{es ? "Saldo a pagar" : "Balance due"}</p>
              <p className="text-[22px] font-semibold tabular-nums text-[#0b1f3a]">{money(due)}</p>
            </div>
            <PayNow token={params.token} balance={due} cashBalance={view.cashBalance} f={view.f} partial={Boolean(acct?.allow_partial)} lang={lang} offlineNote={acct?.offline_note ?? null}
              brand={pdfOf(prefs.pdf_settings).accent} company={company} logo={prefs.logo_url} />
          </div>
        </div>
      )}
      <div className="px-2 py-6 sm:px-6 print:p-0">
        <DocPaper doc={doc} lines={p.lines ?? []} prefs={prefs} companyName={company} status={status} lang={lang} tz={safeTz(zone)} cardPct={doc.kind === "invoice" ? pct : 0} />
      </div>
      {signed.some((x) => x.signedUrl) && (
        <section className="mx-auto max-w-[860px] px-4 pb-8 print:hidden">
          <h2 className="mb-3 text-[16px] font-semibold text-[#0b1f3a]">{es ? "Fotos de los árboles" : "Tree photos"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {shots.map((x, i) => signed[i]?.signedUrl && (
              <figure key={x.path} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={signed[i].signedUrl} alt={x.name} loading="lazy" className="h-64 w-full bg-slate-100 object-contain" />
                <figcaption className="px-4 py-2.5 text-[14px] font-medium text-[#0b1f3a]">{x.name}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      {!hidesBrand(prefs) && <p className="pb-8 text-center text-xs text-slate-400 print:hidden">{L.share.sentWith}</p>}
    </main>
  );
}

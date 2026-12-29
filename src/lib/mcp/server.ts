import { APP_VERSION } from "@/lib/version";
import { McpCtx, ToolError } from "@/lib/mcp/context";
import { TOOLS } from "@/lib/mcp/tools";

// =====================================================================
// Paso 8 · Protocolo MCP (JSON-RPC 2.0, "Streamable HTTP" sin sesión).
// Cada POST trae un mensaje (o un lote) y se contesta en JSON. Sin estado entre peticiones:
// funciona igual en Vercel (cada petición puede caer en otro servidor).
// =====================================================================
const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const LATEST = SUPPORTED[0];

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Reply = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string; data?: unknown } };

const INSTRUCTIONS = [
  "BrightPro is a field-service CRM (customers, quotes, invoices, jobs/schedule, crews, inventory, expenses).",
  "Start with today_summary when the user asks what needs attention. For 'notifications' use notifications; for new money use payments_received; for 'everything' / 'the full report' / a daily briefing use full_report. Amounts are USD; dates use the business time zone.",
  "Every tool respects the user's role: technicians only see their own jobs and no money.",
  "Writing is limited to DRAFTS (create_draft, create_invoice_from_job). send_document emails the customer: always preview first (confirm=false), show the preview, and only send with confirm=true after the user clearly says yes.",
  "Marketing agencies: to bring data from Ubersuggest or another SEO tool, use seo_clients and then save_seo_keywords for each client. To audit a client (Google Business Profile, website, map, competitors) call seo_audit_start first, follow its steps and finish with seo_audit_save. To fix what an audit found, read it with seo_audit_get.",
  "Answer in the user's language. Each record includes a link to open it in BrightPro.",
].join(" ");

// Paso 8d: logo de BrightPro para la app de IA (especificación MCP 2025-11-25, "icons")
const icons = (site: string) => [
  { src: `${site}/mcp-icon-64.png`, mimeType: "image/png", sizes: ["64x64"] },
  { src: `${site}/mcp-icon-128.png`, mimeType: "image/png", sizes: ["128x128"] },
  { src: `${site}/icon-app-navy-512.png`, mimeType: "image/png", sizes: ["512x512"] },
];

const ok = (id: Msg["id"], result: unknown): Reply => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: Msg["id"], code: number, message: string): Reply => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handleOne(ctx: McpCtx, m: Msg): Promise<Reply | null> {
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(m?.id, -32600, "Invalid request");
  const isNotice = m.id === undefined || m.id === null;
  const p = m.params ?? {};
  try {
    switch (m.method) {
      case "initialize": {
        const asked = String(p.protocolVersion ?? "");
        return ok(m.id, {
          protocolVersion: SUPPORTED.includes(asked) ? asked : LATEST,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "brightpro", title: "BrightPro", version: APP_VERSION, websiteUrl: "https://brightproapp.com",
            description: "BrightPro field-service CRM: jobs, invoices, payments, notifications and reports.", icons: icons(ctx.origin) },
          instructions: INSTRUCTIONS,
        });
      }
      case "ping": return isNotice ? null : ok(m.id, {});
      case "tools/list":
        return ok(m.id, { tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations: { title, ...annotations } })) });
      case "tools/call": {
        const tool = TOOLS.find((t) => t.name === p.name);
        if (!tool) return fail(m.id, -32602, `Unknown tool: ${String(p.name)}`);
        const args = (p.arguments && typeof p.arguments === "object" ? p.arguments : {}) as Record<string, unknown>;
        try {
          const out = await tool.run(ctx, args);
          return ok(m.id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out as Record<string, unknown>, isError: false });
        } catch (e) {
          // Los errores de la herramienta van como resultado (la IA los lee y le explica al usuario)
          const msg = e instanceof ToolError ? e.message : `Something went wrong in BrightPro: ${(e as Error)?.message ?? "unknown error"}`;
          if (!(e instanceof ToolError)) console.error("[mcp] tool", tool.name, e);
          return ok(m.id, { content: [{ type: "text", text: msg }], isError: true });
        }
      }
      case "resources/list": return ok(m.id, { resources: [] });
      case "resources/templates/list": return ok(m.id, { resourceTemplates: [] });
      case "prompts/list": return ok(m.id, { prompts: [] });
      default:
        if (m.method.startsWith("notifications/")) return null;
        return isNotice ? null : fail(m.id, -32601, `Method not found: ${m.method}`);
    }
  } catch (e) {
    console.error("[mcp]", m.method, e);
    return isNotice ? null : fail(m.id, -32603, "Internal error");
  }
}

// Un mensaje o un lote → respuesta(s). null = no hay nada que contestar (solo avisos): 202.
export async function handleRpc(ctx: McpCtx, body: unknown): Promise<Reply | Reply[] | null> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleOne(ctx, m as Msg)))).filter(Boolean) as Reply[];
    return out.length ? out : null;
  }
  return handleOne(ctx, body as Msg);
}

import { authServerMetadata, corsOptions } from "@/lib/mcp/as-metadata";

// Paso 8 · Copia de los datos de OAuth de Supabase Auth (para IAs que los buscan en la dirección de BrightPro)
export const dynamic = "force-dynamic";
export const GET = () => authServerMetadata("oauth-authorization-server");
export const OPTIONS = corsOptions;

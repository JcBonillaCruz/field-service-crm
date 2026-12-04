import { authServerMetadata, corsOptions } from "@/lib/mcp/as-metadata";

// Paso 8 · Igual que oauth-authorization-server, en el formato de OpenID
export const dynamic = "force-dynamic";
export const GET = () => authServerMetadata("openid-configuration");
export const OPTIONS = corsOptions;

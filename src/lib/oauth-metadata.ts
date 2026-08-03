import { OAUTH_SCOPES } from "@/lib/oauth-scopes";
import { authIssuer, mcpResource, publicOrigin } from "@/lib/public-url";

/**
 * RFC 9728 Protected Resource Metadata — the document that tells an MCP client
 * which authorization server guards this server.
 *
 * `resource` has to match the URL the user typed into Claude, character for
 * character, and `authorization_servers[0]` has to be the issuer the tokens
 * actually carry. Both are derived from the same request-time origin as the
 * `WWW-Authenticate` challenge, so they cannot drift apart.
 */
export function protectedResourceMetadata(request: Request) {
  const origin = publicOrigin(request);
  const issuer = authIssuer(origin);

  return {
    resource: mcpResource(origin),
    authorization_servers: [issuer],
    jwks_uri: `${issuer}/jwks`,
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Lanes",
    resource_documentation: origin,
  };
}

/**
 * Discovery documents are public by definition and are read from browsers —
 * the MCP Inspector is one — so they answer any origin. There is nothing here
 * that isn't already public: URLs and scope names.
 */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version",
} as const;

export function metadataResponse(body: unknown): Response {
  return Response.json(body, {
    headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
  });
}

export function metadataPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

import { mcpHandler } from "@better-auth/oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { buildMcpServer } from "@/lib/mcp/server";
import { SCOPE_READ } from "@/lib/oauth-scopes";
import { authIssuer, configuredOrigin, mcpResource, publicOrigin } from "@/lib/public-url";

/** Reads the Authorization header on every request; there is nothing to prerender. */
export const dynamic = "force-dynamic";

/**
 * The MCP endpoint: `https://<your domain>/mcp-server`.
 *
 * This is the URL a user pastes into Claude, and — because RFC 8707 binds a
 * token to the resource it was issued for — it is also the audience every
 * access token that reaches here must carry.
 *
 * The handler is built once. Each request gets its own `McpServer` from the
 * factory, closed over that request's caller, so nothing about one connection
 * can leak into the next.
 */
const mcp = createMcpHandler(
  (ctx) =>
    buildMcpServer(
      ctx.authInfo,
      ctx.requestInfo ? publicOrigin(ctx.requestInfo) : (configuredOrigin ?? ""),
    ),
  {
    // Every tool here answers in one shot — nothing streams progress — so a
    // plain JSON response keeps the endpoint stateless, which is what makes it
    // safe to run on a platform that may route consecutive calls to different
    // instances.
    responseMode: "json",
    onerror: (error) => console.error("[mcp]", error),
  },
);

/**
 * CORS is permissive because these responses are authorized by a bearer token
 * and never by a cookie: a hostile page can read nothing here that it couldn't
 * read by asking for it directly, because it has no way to obtain the token.
 *
 * `WWW-Authenticate` has to be exposed explicitly or a browser client can't see
 * the challenge that tells it where to authenticate.
 */
function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handle(request: Request): Promise<Response> {
  const origin = publicOrigin(request);
  const issuer = authIssuer(origin);

  /**
   * Verifies the token against the JWKS this app publishes, and — on failure —
   * answers 401 with
   * `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp-server"`.
   *
   * That header is the whole handshake: it is how a client that has never seen
   * this server discovers where to authenticate. Answering an unauthenticated
   * call with a tool error instead of a 401 is the single most common way an
   * MCP server ends up unconnectable.
   */
  const guarded = mcpHandler(
    {
      verifyOptions: { issuer, audience: mcpResource(origin) },
      jwksUrl: `${issuer}/jwks`,
      // Read access is the floor. Write scope is checked per tool, so a
      // read-only grant still connects and still works — it just can't change
      // anything.
      scopes: [SCOPE_READ],
    },
    async (req, jwt) => {
      const authorization = req.headers.get("authorization") ?? "";

      return mcp.fetch(req, {
        authInfo: {
          token: authorization.replace(/^Bearer /i, ""),
          clientId: typeof jwt.azp === "string" ? jwt.azp : "",
          scopes: typeof jwt.scope === "string" ? jwt.scope.split(" ").filter(Boolean) : [],
          expiresAt: typeof jwt.exp === "number" ? jwt.exp : undefined,
          resource: new URL(mcpResource(origin)),
          // `sub` is the only identity claim trusted downstream; the account is
          // re-read from the database on every call.
          extra: { subject: jwt.sub },
        },
      });
    },
  );

  return withCors(await guarded(request));
}

export { handle as GET, handle as POST, handle as DELETE };

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
      "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
      "Access-Control-Max-Age": "86400",
    },
  });
}

/**
 * Every OAuth discovery document has to state absolute URLs, and they have to
 * be the URLs the *client* used — a mismatch between the `resource` Claude
 * asked for and the `resource` we advertise fails the connection with a
 * discovery error rather than anything that names the real problem.
 *
 * So: prefer the explicitly configured origin, and otherwise reconstruct it
 * from the request, honouring the proxy headers Vercel sets. That keeps
 * preview deployments — each on their own hostname — working without a rebuild.
 */
export const configuredOrigin = (
  process.env.BETTER_AUTH_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
)?.replace(/\/+$/, "");

export function publicOrigin(request: Request): string {
  if (configuredOrigin) return configuredOrigin;

  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");

  return `${proto}://${host}`;
}

/**
 * The MCP endpoint, which is also the OAuth *resource* identifier and the
 * audience every access token is minted for. A token issued for the app is
 * therefore not accepted by the MCP server unless it was asked for by name.
 */
export function mcpResource(origin: string): string {
  return `${origin}/mcp-server`;
}

/**
 * Better Auth mounts at `/api/auth`, and the OAuth provider's issuer is that
 * mount point rather than the bare origin — so this is what goes in
 * `authorization_servers` and what tokens carry as `iss`.
 */
export function authIssuer(origin: string): string {
  return `${origin}/api/auth`;
}

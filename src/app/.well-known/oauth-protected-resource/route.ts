import { metadataPreflight, metadataResponse, protectedResourceMetadata } from "@/lib/oauth-metadata";

/** Derived from the incoming request's origin, so never prerender it. */
export const dynamic = "force-dynamic";

/**
 * `/.well-known/oauth-protected-resource`
 *
 * The path-less fallback. Claude probes the path-aware form first and this one
 * second; other clients only ever try this one. Both describe the same
 * resource — there is only one protected resource here, `/mcp-server`.
 */
export async function GET(request: Request) {
  return metadataResponse(protectedResourceMetadata(request));
}

export async function OPTIONS() {
  return metadataPreflight();
}

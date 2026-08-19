import { metadataPreflight, metadataResponse, protectedResourceMetadata } from "@/lib/oauth-metadata";

/** Derived from the incoming request's origin, so never prerender it. */
export const dynamic = "force-dynamic";

/**
 * `/.well-known/oauth-protected-resource/mcp-server`
 *
 * RFC 9728 inserts the well-known segment *ahead* of the resource's path, so
 * the document for `https://…/mcp-server` lives here. This is the URL the 401
 * from `/mcp-server` points at, and the first place Claude probes when it
 * doesn't get one.
 */
export async function GET(request: Request) {
  return metadataResponse(protectedResourceMetadata(request));
}

export async function OPTIONS() {
  return metadataPreflight();
}

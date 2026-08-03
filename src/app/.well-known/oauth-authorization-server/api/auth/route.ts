import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";
import { metadataPreflight } from "@/lib/oauth-metadata";

export const dynamic = "force-dynamic";

/**
 * `/.well-known/oauth-authorization-server/api/auth`
 *
 * RFC 8414 metadata for the issuer `https://…/api/auth`. The nesting looks odd
 * and is exactly right: the spec inserts the well-known segment ahead of the
 * issuer's path, and Better Auth's issuer is its own mount point.
 *
 * Better Auth already answers the OpenID-style sibling of this document at
 * `/api/auth/.well-known/oauth-authorization-server` — it can serve anything
 * under its own prefix. What it cannot do is answer at the site root, and this
 * is the form a spec-compliant client tries first.
 */
export const GET = oauthProviderAuthServerMetadata(auth, {
  headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  },
});

export async function OPTIONS() {
  return metadataPreflight();
}

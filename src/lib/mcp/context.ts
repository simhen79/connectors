import "server-only";

import type { AuthInfo } from "@modelcontextprotocol/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { user } from "@/lib/db/schema";
import type { OrgContext } from "@/lib/authz";
import { SCOPE_WRITE } from "@/lib/oauth-scopes";
import { resolveOrgContext } from "@/lib/services/organizations";
import { fail, ok, type Result } from "@/lib/services/result";

/** Who is calling, established from the access token and re-read from the database. */
export type McpCaller = {
  user: { id: string; name: string; email: string; image: string | null };
  scopes: string[];
  /** This deployment's public origin — used to turn invite tokens into links. */
  origin: string;
};

/**
 * The token's `sub` is the only identity claim trusted here. Name and email are
 * read from the database rather than from the token's claims, so a stale token
 * can't put an old email on a card, and a deleted user's token stops working
 * immediately instead of at expiry.
 */
export async function resolveCaller(
  authInfo: AuthInfo | undefined,
  origin: string,
): Promise<Result<McpCaller>> {
  const subject = authInfo?.extra?.subject;
  if (typeof subject !== "string" || subject === "") {
    return fail("This access token doesn't identify a user.");
  }

  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, subject))
    .limit(1);

  if (!row) return fail("The account this token belongs to no longer exists.");

  return ok({ user: row, scopes: authInfo?.scopes ?? [], origin });
}

/**
 * Resolves the organisation for one tool call and hands back the same
 * `OrgContext` the web UI's pages get — so the services cannot tell the two
 * apart, and cannot apply different rules to them.
 */
export async function orgContextFor(
  caller: McpCaller,
  organizationId?: string,
): Promise<Result<OrgContext>> {
  return resolveOrgContext(caller.user, organizationId);
}

/**
 * Read access is already proven — the request never reaches a tool without the
 * `board:read` scope. Writing is checked per call, so a connection granted only
 * read access fails with an explanation rather than a permission error the
 * agent can't act on.
 */
export function assertCanWrite(caller: McpCaller): string | null {
  if (caller.scopes.includes(SCOPE_WRITE)) return null;
  return `This connection was granted read-only access. Reconnect Lanes and approve the "${SCOPE_WRITE}" permission to make changes.`;
}

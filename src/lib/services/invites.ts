import "server-only";

import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { inviteLink } from "@/lib/db/schema";
import { can, type OrgContext, type Role } from "@/lib/authz";
import { fail, failure, ok, type Result } from "@/lib/services/result";

const ADMIN_ONLY = "Only owners and admins can manage invite links.";

const INVITE_LIFETIME_DAYS = 7;

/** `base64url` avoids `+` and `/`, which break when pasted into a chat app. */
function newToken(): string {
  return randomBytes(24).toString("base64url");
}

export type InviteLinkView = {
  id: string;
  token: string;
  role: Role;
  /** Relative — the caller knows its own public origin, this module doesn't. */
  path: string;
  expiresAt: string;
  createdAt: string;
};

function toView(row: {
  id: string;
  token: string;
  role: string;
  expiresAt: Date;
  createdAt: Date;
}): InviteLinkView {
  return {
    id: row.id,
    token: row.token,
    role: row.role as Role,
    path: `/join/${row.token}`,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

/** The live links only — revoked and expired ones are noise to a caller. */
export async function listInviteLinks(ctx: OrgContext): Promise<Result<InviteLinkView[]>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  const rows = await db
    .select()
    .from(inviteLink)
    .where(
      and(
        eq(inviteLink.organizationId, ctx.orgId),
        isNull(inviteLink.revokedAt),
        // Let the database compare against its own clock — the one that
        // stamped `expiresAt`.
        sql`${inviteLink.expiresAt} > now()`,
      ),
    )
    .orderBy(desc(inviteLink.createdAt));

  return ok(rows.map(toView));
}

export async function createInviteLink(
  ctx: OrgContext,
  role: Role,
): Promise<Result<InviteLinkView>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  // An owner invite link is an ownership giveaway to anyone who sees the URL.
  // This is why `role` is validated here rather than trusted from the caller.
  if (role === "owner") return fail("Invite links cannot grant ownership.");
  if (role !== "admin" && role !== "member") return fail("That isn't a role.");

  try {
    // Exactly one live link per role: two live "member" links with no way to
    // tell them apart is a support problem nobody needs.
    await db
      .update(inviteLink)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(inviteLink.organizationId, ctx.orgId),
          eq(inviteLink.role, role),
          isNull(inviteLink.revokedAt),
        ),
      );

    const expiresAt = new Date(Date.now() + INVITE_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
    const token = newToken();

    const [created] = await db
      .insert(inviteLink)
      .values({
        organizationId: ctx.orgId,
        token,
        role,
        createdBy: ctx.user.id,
        expiresAt,
      })
      .returning();

    return ok(toView(created));
  } catch (error) {
    return failure(error, "Could not create the link.");
  }
}

export async function revokeInviteLink(ctx: OrgContext, id: string): Promise<Result<null>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  try {
    const result = await db
      .update(inviteLink)
      .set({ revokedAt: new Date() })
      // Scoped to the active org, so a link id from elsewhere matches nothing.
      .where(and(eq(inviteLink.id, id), eq(inviteLink.organizationId, ctx.orgId)))
      .returning({ id: inviteLink.id });

    if (result.length === 0) return fail("Link not found");
    return ok(null);
  } catch (error) {
    return failure(error, "Could not revoke the link.");
  }
}

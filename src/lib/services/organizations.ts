import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member, organization } from "@/lib/db/schema";
import type { OrgContext, Role } from "@/lib/authz";
import { fail, ok, type Result } from "@/lib/services/result";

export type OrgSummary = {
  id: string;
  name: string;
  slug: string | null;
  role: Role;
  joinedAt: Date;
};

/** Every organisation this user belongs to, with the role they hold in each. */
export async function listUserOrganizations(userId: string): Promise<OrgSummary[]> {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(organization.name));

  return rows.map((row) => ({ ...row, role: row.role as Role }));
}

/**
 * Turns "this user, maybe this organisation" into the same `OrgContext` the
 * pages get from `requireOrg`.
 *
 * A browser gets its organisation from the session's `activeOrganizationId`.
 * An access token has no session and no notion of which board is on screen, so
 * the organisation has to come from the call — and when the caller says
 * nothing and the answer is unambiguous, from the single membership.
 *
 * The membership is read here rather than trusted from the token, which is what
 * makes a removal or a demotion take effect on the very next tool call instead
 * of whenever the token expires.
 */
export async function resolveOrgContext(
  user: { id: string; name: string; email: string; image?: string | null },
  organizationId?: string,
): Promise<Result<OrgContext>> {
  if (organizationId) {
    const [m] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, organizationId), eq(member.userId, user.id)))
      .limit(1);

    // Same wording whether the organisation doesn't exist or the user simply
    // isn't in it — telling the two apart confirms the existence of an
    // organisation the caller has no business knowing about.
    if (!m) {
      return fail(
        `You aren't a member of organisation ${organizationId}. Call list_organizations to see the ones you can use.`,
      );
    }

    return ok({ user, orgId: organizationId, role: m.role as Role });
  }

  const orgs = await listUserOrganizations(user.id);

  if (orgs.length === 0) {
    return fail(
      "You don't belong to any organisation yet. Create one in Lanes first — a board only exists inside an organisation.",
    );
  }
  if (orgs.length > 1) {
    const names = orgs.map((o) => `${o.name} (${o.id})`).join(", ");
    return fail(
      `You belong to more than one organisation, so this call needs an explicit organizationId. Choose one of: ${names}.`,
    );
  }

  return ok({ user, orgId: orgs[0].id, role: orgs[0].role });
}

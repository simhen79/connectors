import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member, user } from "@/lib/db/schema";
import { can, type OrgContext, type Role } from "@/lib/authz";
import { fail, failure, ok, type Result } from "@/lib/services/result";

const ADMIN_ONLY = "Only owners and admins can manage members.";

/** What the board and the members table both need — not the full member record. */
export type OrgMember = {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  joinedAt: Date;
};

const RANK: Record<Role, number> = { owner: 0, admin: 1, member: 2 };

/**
 * Sorted owners first, then admins, then members, so the list reads as a
 * hierarchy rather than an arbitrary order.
 *
 * Read straight from the database rather than through `auth.api.listMembers`,
 * which needs a session — and a tool call authenticated by an access token
 * hasn't got one. The org id has already been proven to belong to the caller.
 */
export async function listOrgMembers(orgId: string): Promise<OrgMember[]> {
  const rows = await db
    .select({
      memberId: member.id,
      userId: member.userId,
      name: user.name,
      email: user.email,
      image: user.image,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, orgId))
    .orderBy(asc(user.name));

  return rows
    .map((row) => ({ ...row, role: row.role as Role }))
    .sort((a, b) => RANK[a.role] - RANK[b.role] || a.name.localeCompare(b.name));
}

export async function readMembers(ctx: OrgContext): Promise<Result<OrgMember[]>> {
  return ok(await listOrgMembers(ctx.orgId));
}

/**
 * Scoping by org id is what rejects a memberId from a different organisation.
 */
async function loadTarget(memberId: string, orgId: string) {
  const [row] = await db
    .select()
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.organizationId, orgId)))
    .limit(1);

  return row ?? null;
}

async function countOwners(orgId: string): Promise<number> {
  const rows = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.role, "owner")));

  return rows.length;
}

/**
 * Every rule below is re-checked here rather than left to Better Auth: a rule
 * that only lives in one caller is not a rule. Each rejection says precisely
 * what happened, which is what lets an agent explain itself instead of retrying.
 */
export async function changeMemberRole(
  ctx: OrgContext,
  memberId: string,
  role: Role,
): Promise<Result<OrgMember>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  if (role !== "owner" && role !== "admin" && role !== "member") {
    return fail("That isn't a role.");
  }

  const target = await loadTarget(memberId, ctx.orgId);
  if (!target) return fail("Member not found");

  // The fastest way to lock yourself out of your own org is demoting yourself
  // with no other owner around.
  if (target.userId === ctx.user.id) {
    return fail("You cannot change your own role.");
  }
  // Checked before the privilege rules below so the error names the real
  // reason: an org with zero owners can never be administered again, and this
  // app has no recovery path.
  if (target.role === "owner" && role !== "owner" && (await countOwners(ctx.orgId)) === 1) {
    return fail("The last owner cannot be demoted.");
  }
  if (target.role === "owner" && ctx.role !== "owner") {
    return fail("Only an owner can change another owner's role.");
  }
  if (role === "owner" && ctx.role !== "owner") {
    return fail("Only an owner can make someone else an owner.");
  }

  try {
    await db.update(member).set({ role }).where(eq(member.id, memberId));

    const updated = (await listOrgMembers(ctx.orgId)).find((m) => m.memberId === memberId);
    return updated ? ok(updated) : fail("Member not found");
  } catch (error) {
    return failure(error, "Could not change the role.");
  }
}

export async function removeMember(
  ctx: OrgContext,
  memberId: string,
): Promise<Result<null>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  const target = await loadTarget(memberId, ctx.orgId);
  if (!target) return fail("Member not found");

  // Leaving an org is a different action with different consequences, and it is
  // out of scope for v1.
  if (target.userId === ctx.user.id) {
    return fail("You cannot remove yourself from the organisation.");
  }
  if (target.role === "owner" && (await countOwners(ctx.orgId)) === 1) {
    return fail("The last owner cannot be removed.");
  }
  if (target.role === "owner" && ctx.role !== "owner") {
    return fail("Only an owner can remove another owner.");
  }

  try {
    // `card.assigneeId` is `set null` on delete, so their cards survive
    // unassigned rather than vanishing with the membership.
    await db.delete(member).where(eq(member.id, memberId));
    return ok(null);
  } catch (error) {
    return failure(error, "Could not remove the member.");
  }
}

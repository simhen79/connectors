"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { member } from "@/lib/db/schema";
import { can, requireOrg, type Role } from "@/lib/authz";
import type { ActionResult } from "@/lib/actions";

const ADMIN_ONLY = "Only owners and admins can manage members.";

/**
 * Better Auth enforces some of this itself, but the app must not depend on
 * that: a rule that only lives in the UI is not a rule. Every one of these is
 * re-checked here, and each rejection says precisely what happened.
 */
async function loadTarget(memberId: string, orgId: string) {
  const [row] = await db
    .select()
    .from(member)
    // Scoping by org id is what rejects a memberId from a different org.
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

export async function changeMemberRole(
  memberId: string,
  role: Role,
): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  if (role !== "owner" && role !== "admin" && role !== "member") {
    return { ok: false, error: "That isn't a role." };
  }

  const target = await loadTarget(memberId, ctx.orgId);
  if (!target) return { ok: false, error: "Member not found" };

  // The fastest way to lock yourself out of your own org is demoting yourself
  // with no other owner around.
  if (target.userId === ctx.user.id) {
    return { ok: false, error: "You cannot change your own role." };
  }
  // Checked before the privilege rules below so the error names the real
  // reason: an org with zero owners can never be administered again, and this
  // app has no recovery path.
  if (target.role === "owner" && role !== "owner" && (await countOwners(ctx.orgId)) === 1) {
    return { ok: false, error: "The last owner cannot be demoted." };
  }
  if (target.role === "owner" && ctx.role !== "owner") {
    return { ok: false, error: "Only an owner can change another owner's role." };
  }
  if (role === "owner" && ctx.role !== "owner") {
    return { ok: false, error: "Only an owner can make someone else an owner." };
  }

  try {
    await auth.api.updateMemberRole({
      body: { memberId, role, organizationId: ctx.orgId },
      headers: await headers(),
    });

    revalidatePath("/members");
    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not change the role.",
    };
  }
}

export async function removeMember(memberId: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  const target = await loadTarget(memberId, ctx.orgId);
  if (!target) return { ok: false, error: "Member not found" };

  // Leaving an org is a different action with different consequences, and it is
  // out of scope for v1.
  if (target.userId === ctx.user.id) {
    return { ok: false, error: "You cannot remove yourself from the organisation." };
  }
  if (target.role === "owner" && (await countOwners(ctx.orgId)) === 1) {
    return { ok: false, error: "The last owner cannot be removed." };
  }
  if (target.role === "owner" && ctx.role !== "owner") {
    return { ok: false, error: "Only an owner can remove another owner." };
  }

  try {
    await auth.api.removeMember({
      body: { memberIdOrEmail: memberId, organizationId: ctx.orgId },
      headers: await headers(),
    });

    revalidatePath("/members");
    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not remove the member.",
    };
  }
}

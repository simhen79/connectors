"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { inviteLink } from "@/lib/db/schema";
import { can, requireOrg, type Role } from "@/lib/authz";
import type { ActionResult } from "@/lib/actions";

const ADMIN_ONLY = "Only owners and admins can manage invite links.";

// Not exported: a "use server" module may only export async functions, and a
// stray const export silently strips every action from the module.
const INVITE_LIFETIME_DAYS = 7;

/** `base64url` avoids `+` and `/`, which break when pasted into a chat app. */
function newToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function generateInviteLink(
  role: Role,
): Promise<ActionResult<{ id: string; token: string; role: Role }>> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  // An owner invite link is an ownership giveaway to anyone who sees the URL.
  // This is why `role` is validated here rather than trusted from the form.
  if (role === "owner") {
    return { ok: false, error: "Invite links cannot grant ownership." };
  }
  if (role !== "admin" && role !== "member") {
    return { ok: false, error: "That isn't a role." };
  }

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
      .returning({ id: inviteLink.id });

    revalidatePath("/members");
    return { ok: true, data: { id: created.id, token, role } };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not create the link.",
    };
  }
}

export async function revokeInviteLink(id: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  try {
    const result = await db
      .update(inviteLink)
      .set({ revokedAt: new Date() })
      // Scoped to the active org, so a link id from elsewhere matches nothing.
      .where(and(eq(inviteLink.id, id), eq(inviteLink.organizationId, ctx.orgId)))
      .returning({ id: inviteLink.id });

    if (result.length === 0) return { ok: false, error: "Link not found" };

    revalidatePath("/members");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not revoke the link.",
    };
  }
}

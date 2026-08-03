"use server";

import { revalidatePath } from "next/cache";
import { requireOrg, type Role } from "@/lib/authz";
import type { ActionResult } from "@/lib/actions";
import * as invites from "@/lib/services/invites";

/**
 * Thin wrappers over `@/lib/services/invites`, which holds the rules the MCP
 * tools are bound by too: admin-or-owner only, never an owner-granting link,
 * and exactly one live link per role.
 */
export async function generateInviteLink(
  role: Role,
): Promise<ActionResult<{ id: string; token: string; role: Role }>> {
  const ctx = await requireOrg();
  const result = await invites.createInviteLink(ctx, role);

  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/members");
  return {
    ok: true,
    data: { id: result.data.id, token: result.data.token, role: result.data.role },
  };
}

export async function revokeInviteLink(id: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  const result = await invites.revokeInviteLink(ctx, id);

  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/members");
  return { ok: true };
}

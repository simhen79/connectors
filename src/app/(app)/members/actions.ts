"use server";

import { revalidatePath } from "next/cache";
import { requireOrg, type Role } from "@/lib/authz";
import type { ActionResult } from "@/lib/actions";
import * as members from "@/lib/services/members";

/**
 * Thin wrappers. The rules — who may promote whom, the last owner who cannot be
 * demoted or removed — are in `@/lib/services/members`, shared with the MCP
 * tools so an agent is bound by exactly the same matrix as the UI.
 */
export async function changeMemberRole(
  memberId: string,
  role: Role,
): Promise<ActionResult> {
  const ctx = await requireOrg();
  const result = await members.changeMemberRole(ctx, memberId, role);

  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/members");
  revalidatePath("/board");
  return { ok: true };
}

export async function removeMember(memberId: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  const result = await members.removeMember(ctx, memberId);

  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/members");
  revalidatePath("/board");
  return { ok: true };
}

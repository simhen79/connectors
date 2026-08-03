"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/authz";
import type { ActionResult } from "@/lib/actions";
import { revokeConnection } from "@/lib/services/connections";

/**
 * Connections belong to the *person*, not the organisation — one Claude
 * connection reaches every board they're a member of. `requireOrg` is still the
 * right gate: it is what proves there is a signed-in user behind this call, and
 * the revoke itself is scoped to that user's id.
 */
export async function disconnectClient(consentId: string): Promise<ActionResult> {
  const { user } = await requireOrg();
  const result = await revokeConnection(user.id, consentId);

  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/settings/connections");
  return { ok: true };
}

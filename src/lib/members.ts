import "server-only";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import type { Role } from "@/lib/authz";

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
 * Fetched once per page and passed down. Sorted owners first, then admins, then
 * members, so the list reads as a hierarchy rather than an arbitrary order.
 */
export async function listOrgMembers(orgId: string): Promise<OrgMember[]> {
  const { members } = await auth.api.listMembers({
    query: { organizationId: orgId, limit: 100 },
    headers: await headers(),
  });

  return members
    .map((m) => ({
      memberId: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      image: m.user.image ?? null,
      role: m.role as Role,
      joinedAt: m.createdAt,
    }))
    .sort((a, b) => RANK[a.role] - RANK[b.role] || a.name.localeCompare(b.name));
}

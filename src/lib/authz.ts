import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { member } from "@/lib/db/schema";

export type Role = "owner" | "admin" | "member";

const RANK: Record<Role, number> = { member: 0, admin: 1, owner: 2 };

export function can(role: Role, minimum: Role): boolean {
  return RANK[role] >= RANK[minimum];
}

export type OrgContext = {
  user: { id: string; name: string; email: string; image?: string | null };
  orgId: string;
  role: Role;
};

/**
 * The security boundary. Every page and every server action that touches org
 * data starts here.
 *
 * The membership is re-read from the database on every call rather than trusted
 * from the session, so a demotion or removal takes effect on the next request
 * instead of when the session expires. That also covers the stale-active-org
 * case: a user removed from an org still carries its id in their session, and
 * without the final check every query would run against an org they left.
 */
export async function requireOrg(): Promise<OrgContext> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const orgId = session.session.activeOrganizationId;
  if (!orgId) redirect("/onboarding");

  const [m] = await db
    .select()
    .from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.userId, session.user.id)))
    .limit(1);

  if (!m) redirect("/onboarding");

  return { user: session.user, orgId, role: m.role as Role };
}

/**
 * Same as `requireOrg`, but redirects when the role is too low. Pages use this;
 * server actions call `requireOrg` and gate on `can(...)` by value so they can
 * return a result instead of redirecting.
 */
export async function requireRole(minimum: Role): Promise<OrgContext> {
  const ctx = await requireOrg();
  if (!can(ctx.role, minimum)) redirect("/board");
  return ctx;
}

import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { can, requireOrg } from "@/lib/authz";
import { db } from "@/lib/db";
import { inviteLink, organization } from "@/lib/db/schema";
import { listOrgMembers } from "@/lib/services/members";
import { MembersTable } from "@/components/members/members-table";
import { InvitePanel, type LiveLink } from "@/components/members/invite-panel";

export default async function MembersPage() {
  const { orgId, role, user } = await requireOrg();
  const canManage = can(role, "admin");

  const [members, [org], links] = await Promise.all([
    listOrgMembers(orgId),
    db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, orgId))
      .limit(1),
    canManage
      ? db
          .select({ id: inviteLink.id, token: inviteLink.token, role: inviteLink.role })
          .from(inviteLink)
          .where(
            and(
              eq(inviteLink.organizationId, orgId),
              isNull(inviteLink.revokedAt),
              gt(inviteLink.expiresAt, new Date()),
            ),
          )
          .orderBy(desc(inviteLink.createdAt))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Members</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Who can see and change {org?.name ?? "this organisation"}&apos;s board.
        </p>
      </header>

      {canManage && (
        <InvitePanel
          initialLink={(links[0] as LiveLink | undefined) ?? null}
          canInviteAdmins={canManage}
        />
      )}

      {/* Seeing who's on the team isn't privileged; changing it is. */}
      <MembersTable
        members={members}
        currentUserId={user.id}
        currentRole={role}
        canManage={canManage}
        orgName={org?.name}
      />
    </main>
  );
}

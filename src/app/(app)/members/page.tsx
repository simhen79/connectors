import { eq } from "drizzle-orm";
import { can, requireOrg } from "@/lib/authz";
import { db } from "@/lib/db";
import { organization } from "@/lib/db/schema";
import { listOrgMembers } from "@/lib/members";
import { MembersTable } from "@/components/members/members-table";

export default async function MembersPage() {
  const { orgId, role, user } = await requireOrg();

  const [members, [org]] = await Promise.all([
    listOrgMembers(orgId),
    db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, orgId))
      .limit(1),
  ]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Members</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Who can see and change {org?.name ?? "this organisation"}&apos;s board.
        </p>
      </header>

      {/* Seeing who's on the team isn't privileged; changing it is. */}
      <MembersTable
        members={members}
        currentUserId={user.id}
        currentRole={role}
        canManage={can(role, "admin")}
        orgName={org?.name}
      />
    </main>
  );
}

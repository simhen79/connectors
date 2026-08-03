import { can, requireOrg } from "@/lib/authz";
import { getBoard } from "@/lib/board";
import { listOrgMembers } from "@/lib/services/members";
import { Board } from "@/components/board/board";

export default async function BoardPage() {
  const { orgId, role } = await requireOrg();

  // Members are fetched once here and passed down, rather than per card.
  const [lists, members] = await Promise.all([getBoard(orgId), listOrgMembers(orgId)]);

  return <Board lists={lists} members={members} canManageLists={can(role, "admin")} />;
}

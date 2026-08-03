import { can, requireOrg } from "@/lib/authz";
import { getBoard } from "@/lib/board";
import { Board } from "@/components/board/board";

export default async function BoardPage() {
  const { orgId, role } = await requireOrg();
  const lists = await getBoard(orgId);

  return <Board lists={lists} canManageLists={can(role, "admin")} />;
}

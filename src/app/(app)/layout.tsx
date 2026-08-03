import Link from "next/link";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { requireOrg } from "@/lib/authz";
import { db } from "@/lib/db";
import { organization } from "@/lib/db/schema";
import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { NavLink } from "@/components/nav-link";
import { OrgSwitcher } from "@/components/org-switcher";
import { UserMenu } from "@/components/user-menu";
import { Toaster } from "@/components/ui/sonner";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  // One place, so protection is written once. /join/[token] deliberately lives
  // outside this group — an invite link has to work while signed out.
  const { user, orgId } = await requireOrg();
  await headers(); // keep this segment dynamic

  const [org] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b">
        <div className="flex h-14 items-center gap-2 px-4 sm:gap-4 sm:px-6">
          <Link href="/board" className="font-semibold tracking-tight">
            Lanes
          </Link>
          <span className="text-muted-foreground/40">/</span>
          <OrgSwitcher activeOrgId={orgId} activeOrgName={org?.name ?? "Organisation"} />

          <nav className="ml-auto flex items-center gap-1">
            <NavLink href="/board">Board</NavLink>
            <NavLink href="/members">Members</NavLink>
          </nav>

          <UserMenu name={user.name} email={user.email} />
        </div>
      </header>

      <div className="flex flex-1 flex-col overflow-hidden">{children}</div>
      <Toaster position="bottom-right" />
    </div>
  );
}

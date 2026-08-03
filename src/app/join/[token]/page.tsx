import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { inviteLink, member, organization } from "@/lib/db/schema";
import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/**
 * Deliberately outside the (app) group: that layout redirects signed-out users
 * to sign-in, which would break the entire point of an invite link.
 */
export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  const { token } = await params;

  const [link] = await db
    .select({
      id: inviteLink.id,
      organizationId: inviteLink.organizationId,
      role: inviteLink.role,
      revokedAt: inviteLink.revokedAt,
      // Let the database do the comparison. Reading the clock during render is
      // impure, and the database's clock is the one that stamped `expiresAt`.
      isExpired: sql<boolean>`${inviteLink.expiresAt} <= now()`,
      orgName: organization.name,
    })
    .from(inviteLink)
    .innerJoin(organization, eq(organization.id, inviteLink.organizationId))
    .where(eq(inviteLink.token, token))
    .limit(1);

  // Three distinct messages: each names what actually happened.
  if (!link) {
    return <JoinProblem title="This invite link isn’t valid." detail="Check the link and try again — it may have been mistyped." />;
  }
  if (link.revokedAt) {
    return <JoinProblem title="This invite link has been revoked." detail="Ask whoever shared it for a new one." />;
  }
  if (link.isExpired) {
    return <JoinProblem title="This invite link has expired." detail="Invite links last seven days. Ask for a fresh one." />;
  }

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  // Carry the token through sign-up and come back here afterwards.
  if (!session) {
    redirect(`/sign-up?redirect=${encodeURIComponent(`/join/${token}`)}`);
  }

  // "Am I already a member?" then "add me" is a read-modify-write, and this
  // route can be hit twice at once (a prefetch alongside the real navigation,
  // or an impatient second click). Both requests would see no membership and
  // both would add one. The advisory lock serialises them per user-and-org, so
  // the second request waits and then sees the first one's row.
  const lockKey = `join:${link.organizationId}:${session.user.id}`;

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

    const [existing] = await tx
      .select({ id: member.id })
      .from(member)
      .where(
        and(
          eq(member.organizationId, link.organizationId),
          eq(member.userId, session.user.id),
        ),
      )
      .limit(1);

    // Re-clicking your own link should land you on the board, not throw.
    if (existing) return;

    await auth.api.addMember({
      body: {
        userId: session.user.id,
        // Read from the row inside this request — never from the URL or a form.
        role: link.role as "admin" | "member",
        organizationId: link.organizationId,
      },
    });
  });

  // The joining user's session already exists, so feature 04's
  // `session.create.before` hook won't fire. Without this they land on
  // /onboarding despite having just joined.
  await auth.api.setActiveOrganization({
    body: { organizationId: link.organizationId },
    headers: requestHeaders,
  });

  redirect("/board");
}

function JoinProblem({ title, detail }: { title: string; detail: string }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
            Go to Lanes
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

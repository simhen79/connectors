import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { OnboardingForm } from "./onboarding-form";

// See the note in ../sign-in/page.tsx — the setup notice must never be baked
// into static HTML at build time.
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in?redirect=/onboarding");

  // Also the "create another organisation" page, reached from the switcher.
  const organisations = await auth.api.listOrganizations({
    headers: await headers(),
  });
  const isFirst = organisations.length === 0;

  return <OnboardingForm isFirst={isFirst} />;
}

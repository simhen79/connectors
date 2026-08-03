import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { safeRedirect } from "@/lib/redirect";
import { SignUpForm } from "./sign-up-form";

// See the note in ../sign-in/page.tsx — the setup notice must never be baked
// into static HTML at build time.
export const dynamic = "force-dynamic";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  const { redirect } = await searchParams;
  return <SignUpForm redirectTo={safeRedirect(redirect)} />;
}

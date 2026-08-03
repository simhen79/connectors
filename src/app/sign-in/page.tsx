import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { safeRedirect } from "@/lib/redirect";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  const { redirect } = await searchParams;
  return <SignInForm redirectTo={safeRedirect(redirect)} />;
}

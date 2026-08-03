import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { safeRedirect } from "@/lib/redirect";
import { SignUpForm } from "./sign-up-form";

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

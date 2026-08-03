import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { safeRedirect } from "@/lib/redirect";
import { SignInForm } from "./sign-in-form";

/**
 * Never prerender this page. It short-circuits to a setup notice when the
 * environment is missing, and on a host where the build runs before the
 * environment variables are attached, that notice would be baked into static
 * HTML and keep being served long after the variables were set.
 */
export const dynamic = "force-dynamic";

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

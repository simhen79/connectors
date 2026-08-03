import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { ConsentForm } from "./consent-form";

/** Reads a live session and a per-request query. Never prerender it. */
export const dynamic = "force-dynamic";

/**
 * Where the OAuth authorization flow pauses to ask the human a question.
 *
 * `/oauth2/authorize` redirects here with the whole authorization request in
 * the query string, signed. This page reads it only to *describe* what is being
 * asked; the signed copy in the URL is what the server verifies when the answer
 * comes back, so nothing rendered here can widen the grant.
 */
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  const params = await searchParams;
  const clientId = typeof params.client_id === "string" ? params.client_id : undefined;
  const scope = typeof params.scope === "string" ? params.scope : "";

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  // Landing here signed out means the flow was interrupted — a bookmarked
  // consent URL, or a session that expired mid-connect. Send them through
  // sign-in carrying the authorization request, which resumes it on success.
  if (!session) {
    const query = new URLSearchParams(
      Object.entries(params).flatMap(([key, value]) =>
        typeof value === "string" ? [[key, value] as [string, string]] : [],
      ),
    );
    redirect(`/sign-in?${query.toString()}`);
  }

  if (!clientId) {
    return (
      <ConsentProblem
        title="This authorization request is incomplete."
        detail="It's missing the application it belongs to. Start the connection again from the app you're connecting."
      />
    );
  }

  // Never render a client's name straight from the query string — that is how a
  // consent screen gets talked into vouching for an app that isn't asking.
  // These fields come from the registered client record.
  const client = await auth.api
    .getOAuthClientPublic({ query: { client_id: clientId }, headers: requestHeaders })
    .catch(() => null);

  if (!client) {
    return (
      <ConsentProblem
        title="We don't recognise that application."
        detail="It may have been removed since the request started. Try connecting again."
      />
    );
  }

  return (
    <ConsentForm
      clientName={client.client_name ?? "An unnamed application"}
      clientUri={client.client_uri ?? null}
      policyUri={client.policy_uri ?? null}
      tosUri={client.tos_uri ?? null}
      scopes={scope.split(" ").filter(Boolean)}
      userEmail={session.user.email}
    />
  );
}

function ConsentProblem({ title, detail }: { title: string; detail: string }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm text-center">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{detail}</p>
      </div>
    </main>
  );
}

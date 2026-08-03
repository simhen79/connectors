import { createAuthClient } from "better-auth/react";
import { organizationClient } from "better-auth/client/plugins";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";

export const authClient = createAuthClient({
  /**
   * `oauthProviderClient` looks like a no-op and isn't: it forwards the current
   * page's query string as `oauth_query` on every write request. That is how a
   * sign-in or a consent performed on `/sign-in?...` or `/consent?...` is
   * recognised as *part of an authorization flow* rather than an ordinary one,
   * and it is what lets the server hand back the redirect that resumes it.
   */
  plugins: [organizationClient(), oauthProviderClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;

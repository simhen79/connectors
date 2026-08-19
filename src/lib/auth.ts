import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { jwt } from "better-auth/plugins/jwt";
import { oauthProvider } from "@better-auth/oauth-provider";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member } from "@/lib/db/schema";
import { configuredOrigin, mcpResource } from "@/lib/public-url";
import { OAUTH_SCOPES } from "@/lib/oauth-scopes";

/**
 * Vercel gives every deployment its own hostname, so a hard-coded
 * BETTER_AUTH_URL only ever matches one of them. Prefer the explicit value
 * (set it to your real domain in production), and fall back to whatever host
 * this deployment happens to be on so preview builds sign in too.
 */
const baseURL = configuredOrigin;

export const auth = betterAuth({
  baseURL,
  trustedOrigins: baseURL ? [baseURL] : undefined,
  database: drizzleAdapter(db, { provider: "pg" }),
  // No email verification: this build has no mail provider, so requiring it
  // would lock every account out at the door. Sign-up logs you straight in.
  emailAndPassword: { enabled: true },
  // The JWT plugin also mounts a `/token` endpoint that hands the *current
  // session* a JWT. Nothing here uses it, and leaving it up next to the OAuth
  // token endpoint is one confusable route too many.
  disabledPaths: ["/token"],
  // No teams — orgs plus the three built-in roles are the whole model.
  plugins: [
    organization(),
    // Signs access tokens so the MCP route can verify them against the JWKS
    // without a database round-trip on every tool call.
    jwt(),
    oauthProvider({
      loginPage: "/sign-in",
      consentPage: "/consent",
      scopes: [...OAUTH_SCOPES],
      /**
       * Claude registers itself the first time somebody connects, so there is
       * no client to create by hand. It registers as a *public* client — it
       * cannot keep a secret — which is why unauthenticated registration is on
       * and why PKCE (S256, enforced by default here) is what actually secures
       * the code exchange.
       */
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultScopes: [...OAUTH_SCOPES],
      /**
       * RFC 8707 audience binding: Claude asks for `resource=<the /mcp-server URL>`
       * and the token comes back stamped with that audience. Without this the
       * token endpoint rejects the resource it has never heard of, and with it
       * a token minted for this app can't be replayed against a different one.
       */
      validAudiences: baseURL ? [mcpResource(baseURL)] : undefined,
      // The two discovery documents live in `src/app/.well-known/` because
      // Better Auth is mounted under /api/auth and can't serve the root paths
      // itself. They exist — so stop asking.
      silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
    }),
  ],
  databaseHooks: {
    session: {
      create: {
        // Land a returning user in an org rather than dumping them into
        // onboarding. A brand-new user has no memberships, so this is null and
        // they go to onboarding — that is the intended path, not an error.
        before: async (session) => {
          const [first] = await db
            .select({ organizationId: member.organizationId })
            .from(member)
            .where(eq(member.userId, session.userId))
            .limit(1);

          return {
            data: {
              ...session,
              activeOrganizationId: first?.organizationId ?? null,
            },
          };
        },
      },
    },
  },
});

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member } from "@/lib/db/schema";

/**
 * Vercel gives every deployment its own hostname, so a hard-coded
 * BETTER_AUTH_URL only ever matches one of them. Prefer the explicit value
 * (set it to your real domain in production), and fall back to whatever host
 * this deployment happens to be on so preview builds sign in too.
 */
const baseURL =
  process.env.BETTER_AUTH_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);

export const auth = betterAuth({
  baseURL,
  trustedOrigins: baseURL ? [baseURL] : undefined,
  database: drizzleAdapter(db, { provider: "pg" }),
  // No email verification: this build has no mail provider, so requiring it
  // would lock every account out at the door. Sign-up logs you straight in.
  emailAndPassword: { enabled: true },
  // No teams — orgs plus the three built-in roles are the whole model.
  plugins: [organization()],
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

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/lib/db";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  // No email verification: this build has no mail provider, so requiring it
  // would lock every account out at the door. Sign-up logs you straight in.
  emailAndPassword: { enabled: true },
});

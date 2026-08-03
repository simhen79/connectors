export const hasDatabase = Boolean(process.env.POSTGRES_URL);

export const hasAuthSecret = Boolean(process.env.BETTER_AUTH_SECRET);

/**
 * The MCP connector needs a *stable* public URL, not merely a reachable one.
 *
 * OAuth binds every access token to the exact resource URL the client asked
 * for, and the discovery document has to advertise that same string. Falling
 * back to `VERCEL_URL` keeps sign-in working on preview deployments, but it
 * changes on every deploy — so a connector added against a custom domain would
 * be handed an identifier that doesn't match what the user typed.
 *
 * The app runs fine without this. The connector does not.
 */
export const hasStablePublicUrl = Boolean(process.env.BETTER_AUTH_URL);

/** Names of the environment variables that must be set for the app to work. */
export function missingEnvKeys(): string[] {
  const missing: string[] = [];
  if (!hasDatabase) missing.push("POSTGRES_URL");
  if (!hasAuthSecret) missing.push("BETTER_AUTH_SECRET");
  return missing;
}

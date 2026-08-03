export const hasDatabase = Boolean(process.env.POSTGRES_URL);

export const hasAuthSecret = Boolean(process.env.BETTER_AUTH_SECRET);

/** Names of the environment variables that must be set for the app to work. */
export function missingEnvKeys(): string[] {
  const missing: string[] = [];
  if (!hasDatabase) missing.push("POSTGRES_URL");
  if (!hasAuthSecret) missing.push("BETTER_AUTH_SECRET");
  return missing;
}

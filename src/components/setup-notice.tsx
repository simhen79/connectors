import { missingEnvKeys } from "@/lib/env";

const WHAT_TO_DO: Record<string, string> = {
  POSTGRES_URL:
    "Add it to .env (postgresql://app:app@localhost:5432/app) and run pnpm db:up.",
  BETTER_AUTH_SECRET:
    'Add it to .env. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"',
};

/**
 * Rendered instead of anything that needs the database or auth when the
 * environment isn't configured. Booting with a plain explanation beats a stack
 * trace — this is the first thing anyone cloning the repo will see.
 */
export function SetupNotice({ missing }: { missing: string[] }) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 p-8">
      <h1 className="text-xl font-semibold tracking-tight">Lanes isn&apos;t configured yet</h1>
      <p className="text-sm text-muted-foreground">
        {missing.length === 1
          ? "One environment variable is missing:"
          : `${missing.length} environment variables are missing:`}
      </p>
      <ul className="flex flex-col gap-3">
        {missing.map((key) => (
          <li key={key} className="rounded-lg border p-3">
            <code className="text-sm font-medium">{key}</code>
            <p className="mt-1 text-sm text-muted-foreground">{WHAT_TO_DO[key]}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Restart the dev server once they&apos;re set.
      </p>
    </div>
  );
}

/** Convenience wrapper: returns the notice, or null when everything is set. */
export function SetupNoticeIfMisconfigured() {
  const missing = missingEnvKeys();
  if (missing.length === 0) return null;
  return <SetupNotice missing={missing} />;
}

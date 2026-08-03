/**
 * What every service function returns.
 *
 * The services are shared by two callers with different needs — server actions
 * render the error in the UI, MCP tools hand it back to an agent — so a
 * *failure* has to be a value, not an exception. An agent that receives
 * "Only owners and admins can change lists." can explain itself and stop; one
 * that receives a stack trace cannot.
 *
 * `ActionResult` in `@/lib/actions` stays the UI's type. This one is stricter:
 * on success the data is always there.
 */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail(error: string): Result<never> {
  return { ok: false, error };
}

/**
 * For the `catch` arm. The org-scoping helpers throw "List not found" and
 * friends, and those messages are better than any fallback — so prefer them,
 * and keep the fallback for the genuinely unexpected.
 */
export function failure(error: unknown, fallback: string): Result<never> {
  return { ok: false, error: error instanceof Error ? error.message : fallback };
}

/**
 * Server actions return a discriminated result rather than throwing at the UI.
 * Throwing is reserved for genuine programmer error; an authorization failure
 * is an expected outcome with a message worth showing.
 */
export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * When sign-in or sign-up happens in the middle of an OAuth authorization —
 * someone connecting Lanes to Claude who wasn't signed in yet — Better Auth
 * answers with the next URL in that flow instead of the plain success payload.
 *
 * Following it has to be a full page load, not a client-side `router.push`:
 * the destination is `/api/auth/oauth2/...` and, a hop later, the OAuth
 * client's own origin. Next's router only knows how to navigate within this app.
 *
 * @returns true when a redirect was taken and the caller should stop.
 */
export function followOAuthRedirect(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;

  const { redirect, url } = data as { redirect?: unknown; url?: unknown };
  if (redirect !== true || typeof url !== "string" || url === "") return false;

  window.location.href = url;
  return true;
}

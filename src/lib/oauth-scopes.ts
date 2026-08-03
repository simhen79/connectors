/**
 * The scopes an OAuth client — Claude, or anything else speaking MCP — can ask
 * for. Kept in their own module because both the auth config and the MCP route
 * need them, and importing `@/lib/auth` from the route would drag the whole
 * server-side auth instance into places that only want the strings.
 *
 * `openid`/`profile`/`email` identify the user, `offline_access` is what makes
 * a refresh token possible (Claude appends it whenever the server advertises
 * it), and the two `board:` scopes are this app's own.
 */
export const OAUTH_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "board:read",
  "board:write",
] as const;

export type OAuthScope = (typeof OAUTH_SCOPES)[number];

/** Reading anything at all requires this. */
export const SCOPE_READ = "board:read";

/** Every tool that changes data requires this on top of `board:read`. */
export const SCOPE_WRITE = "board:write";

/**
 * What the consent screen says out loud. A scope with no entry here is still
 * valid — it just renders as its raw name, which is the right failure mode for
 * a screen whose whole job is to be honest about what is being granted.
 */
export const SCOPE_DESCRIPTIONS: Record<string, string> = {
  openid: "Confirm who you are",
  profile: "See your name and avatar",
  email: "See your email address",
  offline_access: "Stay connected when you're away",
  "board:read": "Read your boards, cards, members and invite links",
  "board:write":
    "Create, edit, move and delete cards and lists, and manage members and invites",
};

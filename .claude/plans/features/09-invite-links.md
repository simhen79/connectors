# 09 — Invite links

**Goal:** An admin generates a link, anyone who opens it joins the organisation with the link's role. Copy link → incognito → sign up → you're on the board.

**Depends on:** 08 (and on 03's `?redirect=` support). **Blocks:** nothing.

---

## Why this isn't Better Auth's `invitation`

Better Auth ships an invitation flow, and it is tied to a specific email address: you invite `sam@acme.com`, and only `sam@acme.com` can accept. That is the more secure design and the wrong one for a demo — it forces you to sign up as an exact address on camera, and it needs a mail provider to be useful at all.

So the open link is our own table. Better Auth's generated `invitation` table stays in the schema, unused; deleting it means fighting the CLI on every regeneration.

---

## Technical details

### Schema — `src/lib/db/schema.ts`

```ts
export const inviteLink = pgTable("invite_link", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  organizationId: text("organization_id").notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  role: text("role").notNull(),                    // "admin" | "member" — never "owner"
  createdBy: text("created_by").notNull().references(() => user.id),
  expiresAt: timestamp("expires_at").notNull(),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
```

Then `pnpm db:generate`, read the SQL, `pnpm db:migrate`.

Token generation:

```ts
crypto.randomBytes(24).toString("base64url")   // 32 URL-safe chars
```

`base64url` avoids `+` and `/`, which would need escaping in a URL and would break when pasted into a chat app.

### Actions — on the members page

`generateInviteLink(role)` — admin+:

- **Reject `role === "owner"` outright.** An owner invite link is an ownership giveaway to anyone who sees the URL. This check is the reason `role` is validated server-side rather than trusted from the form.
- An admin may generate `member` and `admin` links.
- Revoke any existing unrevoked link for the same `(org, role)` first, so there is exactly one live link per role. Two live "member" links with no way to tell them apart is a support problem nobody needs.
- `expiresAt` = now + 7 days.

`revokeInviteLink(id)` — admin+, scoped to the active org, sets `revokedAt`.

### The link UI

On `/members`, above the table: a role selector, a Generate button, and — once generated — the URL in a read-only input with a Copy button and a Revoke button, plus "Anyone with this link can join as Member. Expires in 7 days."

Build the URL client-side from `window.location.origin` so there's no `APP_URL` env var to drift out of sync between localhost and a deployment.

### `/join/[token]` — `src/app/join/[token]/page.tsx`

**This route must live outside the `(app)` group**, because feature 04's layout redirects signed-out users to sign-in — which would break the entire point of an invite link.

`params` is async in Next 16: `const { token } = await params;`

Resolution order:

1. **Look up the token.** Missing → "This invite link isn't valid." Revoked → "This invite link has been revoked." `expiresAt` past → "This invite link has expired." Three distinct messages; each names what happened and links home.
2. **Not signed in** → redirect to `/sign-up?redirect=/join/<token>`, with the sign-in link on that page carrying the same `redirect`. After authenticating they come back here and continue at step 3. (This is what feature 03's `?redirect=` support was for.)
3. **Already a member of this org** → set it active and redirect to `/board`. Re-clicking your own link should land you on the board, not throw an error.
4. **Otherwise** → add them with the link's role, set the org active, redirect to `/board`.

The join itself:

```ts
await auth.api.addMember({
  body: { userId: session.user.id, role: link.role, organizationId: link.organizationId },
});
```

> **VERIFY at implementation time:** whether `auth.api.addMember` needs `headers` in `better-auth@1.6.25`. The documented example omits them, which suggests a trusted server-side call, but confirm against the installed types — this call grants org membership, so it is the one place in the app where getting the calling convention wrong matters most. Re-read the link row inside the same request that performs the add; never trust a role passed through the URL or a form.

Because a joining user's session already exists, feature 04's `session.create.before` hook won't fire — **set the active org explicitly** after adding them, or they land on `/onboarding` despite having just joined.

### Expiry is checked, never assumed

`expiresAt` and `revokedAt` are enforced in the lookup on every request. Nothing sweeps the table; an expired row is simply inert. There is no cron in this app and there doesn't need to be.

---

## Acceptance criteria

- [ ] An admin can generate a Member link; the URL appears with working Copy and Revoke buttons.
- [ ] **Incognito** → paste the link → sign up → lands on `/board` for that org, seeing the existing cards. (The demo's centrepiece — run it exactly this way.)
- [ ] The joined user's role matches the link's role, confirmed on `/members`.
- [ ] Generating a second Member link revokes the first; the old URL stops working.
- [ ] A revoked link shows "revoked", an expired link shows "expired", a nonsense token shows "isn't valid" — three different messages.
- [ ] `generateInviteLink("owner")` is rejected server-side even when called directly.
- [ ] A **member** cannot generate or revoke links — no controls, and both actions return `{ ok: false }`.
- [ ] An already-signed-in user opening a link for an org they're **already in** lands on `/board`, not an error.
- [ ] A signed-in user in org A opening a link for org B joins B and lands on B's board with B active.
- [ ] A signed-out user opening a link, signing **in** with an existing account (not signing up), still joins.
- [ ] After joining, the user does **not** get bounced to `/onboarding`.
- [ ] `/join/<token>` is reachable while signed out — it is not inside the `(app)` group.
- [ ] Revoking a link does not remove members who already joined with it.
- [ ] Deleting an org removes its invite links (cascade).

---

## Out of scope

Email delivery of invites (no mail provider in this build). Email-tied invitations. Per-link usage limits or seat counts. Audit trail of who joined via which link. Domain-restricted joining.

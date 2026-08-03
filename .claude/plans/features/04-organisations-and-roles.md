# 04 — Organisations & roles

**Goal:** Multi-tenancy. A user creates or joins an organisation, has a role in it, can switch between orgs, and every protected page hangs off one shell that checks the session server-side.

**Depends on:** 03. **Blocks:** 05, 08.

This is the feature the whole app pivots on — the org *is* the board, so "which org am I in" is the single most important piece of state in the system.

---

## Technical details

### Roles

Better Auth's three built-ins, used as-is:

| | Owner | Admin | Member |
| --- | --- | --- | --- |
| View board, create/edit/move/delete cards | ✅ | ✅ | ✅ |
| Create/rename/delete lists | ✅ | ✅ | ❌ |
| Generate & revoke invite links | ✅ | ✅ | ❌ |
| Remove members, change roles | ✅ | ✅ | ❌ |
| Rename or delete the organisation | ✅ | ❌ | ❌ |

**Deliberately not using `createAccessControl`.** Better Auth's access-control DSL is the right tool for a real permission matrix, but here it would add a statement/role definition file, client-side `ac` wiring, and a second way of asking the same question. Three ordered roles and a `can()` helper is less code and less to explain on camera. If the app ever grows per-resource permissions, that is the moment to adopt it.

### Enable the plugin

`src/lib/auth.ts` — add to the existing config:

```ts
import { organization } from "better-auth/plugins";

plugins: [organization()],
```

No `teams: { enabled: true }` — teams were cut deliberately.

Then regenerate and migrate. **This order matters**, because the hook below imports a table that doesn't exist yet:

```bash
pnpm dlx @better-auth/cli@latest generate --config src/lib/auth.ts --output src/lib/db/auth-schema.ts -y
pnpm db:generate
pnpm db:migrate
```

Read the generated SQL first. This adds `organization`, `member`, `invitation`, and an `activeOrganizationId` column on `session`. (`invitation` is Better Auth's email-tied flow; we don't use it — feature 09 has its own table. Leave it alone rather than fighting the generator.)

### Land people in an org on sign-in

Once `member` exists, add the session hook so a returning user isn't dumped into onboarding:

```ts
databaseHooks: {
  session: {
    create: {
      before: async (session) => {
        const [first] = await db
          .select({ organizationId: member.organizationId })
          .from(member)
          .where(eq(member.userId, session.userId))
          .limit(1);
        return {
          data: { ...session, activeOrganizationId: first?.organizationId ?? null },
        };
      },
    },
  },
}
```

A brand-new user has no memberships, so this is `null` and they go to onboarding. That is the intended path, not an error.

### Client plugin

`src/lib/auth-client.ts`:

```ts
import { organizationClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({ plugins: [organizationClient()] });
```

### `src/lib/authz.ts` — the security boundary

```ts
export type Role = "owner" | "admin" | "member";
const RANK: Record<Role, number> = { member: 0, admin: 1, owner: 2 };

export function can(role: Role, minimum: Role) {
  return RANK[role] >= RANK[minimum];
}

export async function requireOrg() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const orgId = session.session.activeOrganizationId;
  if (!orgId) redirect("/onboarding");

  const [m] = await db.select().from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.userId, session.user.id)))
    .limit(1);
  if (!m) redirect("/onboarding");   // removed from the org mid-session

  return { user: session.user, orgId, role: m.role as Role };
}
```

Two things worth noticing. It re-reads the membership from the database on every call rather than trusting the role in the session — so demoting or removing someone takes effect immediately instead of when their session expires. And it handles the stale-active-org case: if you're removed from an org while signed in, your session still points at it, and without the final check every query would run against an org you no longer belong to.

**Usage.** Pages call `requireOrg()` and let it redirect. Server actions call it too, then gate on role by value so they can return a result instead of a redirect:

```ts
const ctx = await requireOrg();
if (!can(ctx.role, "admin")) return { ok: false, error: "Only admins can do that." };
```

### `/onboarding`

Shown when a signed-in user has no active organisation. A single field — organisation name — and a submit.

Server action `createOrganisation(name)`:

1. `auth.api.getSession`; redirect to `/sign-in` if absent.
2. Slug: lowercase, non-alphanumerics to `-`, trimmed, plus a short random suffix for uniqueness. (Better Auth rejects duplicate slugs; a suffix is cheaper than a check-and-retry loop and invisible to the user.)
3. Create the org — the creator becomes **owner** automatically.
4. Set it active.
5. `redirect("/board")`.

> **VERIFY at implementation time:** the server-side names `auth.api.createOrganization` / `auth.api.setActiveOrganization` against the installed `better-auth@1.6.25` types. If they differ, fall back to the documented client calls — `authClient.organization.create({ name, slug })` then `authClient.organization.setActive({ organizationId })` — and keep step 5 as a client-side `router.push`.

**Starter lists are seeded in feature 05**, where the `list` table exists. Until then a new org lands on an empty board; that is expected and 05 closes it.

If the user already belongs to at least one org, `/onboarding` still works — it's also the "create another organisation" page, reached from the switcher.

### App shell — `src/app/(app)/layout.tsx`

One place, so protection is written once:

```tsx
const { user, orgId, role } = await requireOrg();
```

Header holds: the **Lanes** wordmark, the org switcher, nav links (Board · Members), and a user menu showing the signed-in email with Sign out. Content constrained and padded — cramped edge-to-edge content is the clearest tell of a scaffold.

`/board` and `/members` live inside this group. `/join/[token]` must **not** — it has to be reachable while signed out.

### Org switcher

Client component in the header:

- `authClient.useListOrganizations()` for the list.
- Selecting one → `authClient.organization.setActive({ organizationId })`, then **`router.refresh()`**. Without the refresh the server components keep rendering the previous org's data and it looks like switching is broken.
- A "Create organisation" item at the bottom linking to `/onboarding`.
- With one org, still render it (as a static label or a single-item menu) — it's the thing that tells the viewer which org they're looking at.

---

## Acceptance criteria

- [ ] `organization` and `member` tables exist and `session` has `activeOrganizationId`, all via the Better Auth CLI + a reviewed migration.
- [ ] A new sign-up with no memberships is redirected to `/onboarding`, not to a broken board.
- [ ] Creating an org from `/onboarding` makes the creator **owner** (confirmed in `db:studio`) and lands on `/board`.
- [ ] Signing out and back in returns to that org without passing through onboarding — the session hook works.
- [ ] A second org can be created; the switcher lists both and switching re-renders the page with the other org's data.
- [ ] Signed out, `/board` and `/members` redirect to `/sign-in`.
- [ ] `requireOrg()` reflects a role change immediately: change a member's role in `db:studio`, refresh, and the new role applies without signing out.
- [ ] Delete a user's membership row while they're signed in; their next request redirects to `/onboarding` rather than rendering the org.
- [ ] The header shows the current org, the signed-in email, and a working Sign out.

---

## Out of scope

Teams (cut). Custom access-control roles. Org rename/delete/settings — owner-only in the matrix but not built in v1; leave the row in the table as documentation of intent. Inviting people is feature 09; listing and managing members is feature 08.

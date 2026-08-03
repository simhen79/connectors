# 08 — Members management

**Goal:** A page listing who is in the organisation, with role changes and removal for owners and admins.

**Depends on:** 04. **Blocks:** 09.

No migration — Better Auth's `member` table already exists.

---

## Technical details

### Install

```bash
pnpm dlx shadcn@latest add table alert-dialog
```

### The page — `src/app/(app)/members/page.tsx`

Server component:

```ts
const { orgId, role, user } = await requireOrg();
const members = await auth.api.listMembers({
  query: { organizationId: orgId, limit: 100 },
  headers: await headers(),
});
```

A table of: avatar + name, email, role, joined date, and an actions column. Mark the current user with a "You" badge. Sort owners first, then admins, then members — it reads as a hierarchy rather than an arbitrary list.

Members (role `member`) get the **same table with no actions column**. Seeing who's on the team isn't privileged; changing it is.

### Actions — `src/app/(app)/members/actions.ts`

Both start with `requireOrg()` and `if (!can(ctx.role, "admin")) return { ok: false, ... }`.

`changeMemberRole(memberId, role)` and `removeMember(memberId)`, wrapping `auth.api.updateMemberRole` / `auth.api.removeMember`.

> **VERIFY at implementation time:** confirm the server-side names and body shapes against the installed `better-auth@1.6.25` types. The documented client calls are `authClient.organization.updateMemberRole({ memberId, role, organizationId })` and `authClient.organization.removeMember({ memberIdOrEmail, organizationId })`; the `auth.api.*` equivalents take `{ body, headers }`. If the server variants don't line up, call the client methods from a client component and keep the guard rules below in a server action that runs first.

### The guard rules

Better Auth enforces some of this itself, but the app must not depend on that — every rule is re-checked in our action, because a rule that only lives in the UI is not a rule:

1. **You cannot change your own role.** The fastest way to lock yourself out of your own org is demoting yourself with no other owner around.
2. **You cannot remove yourself.** Leaving an org is a different action with different consequences; it is out of scope for v1.
3. **Admins cannot modify an owner** — not their role, not their membership. Otherwise "admin" is just "owner" with extra steps.
4. **Admins cannot grant the owner role.** Only an owner can create another owner.
5. **The last owner cannot be demoted or removed.** Count owners first; an org with zero owners can never be administered again and there is no recovery path in this app.

Rules 3–5 are the ones a UI-only check would leak. Test them by calling the actions directly, not by clicking.

Each rejection returns a specific message — "The last owner cannot be removed", not "Not allowed". On camera, a precise error explains the model better than any amount of narration.

### Interaction

- Role change: an inline `Select` per row, saving immediately with a toast. Options an admin may not grant are omitted, and the action rejects them anyway.
- Removal: `AlertDialog` naming the person — "Remove Sam from Acme? They lose access immediately. Cards assigned to them stay on the board, unassigned." That last clause is true because of feature 05's `set null`, and it's the question everyone asks.
- `revalidatePath("/members")` after either.

### Empty state

An org of one shows the owner plus a prompt pointing at feature 09's invite link. That is the natural bridge into the next part of the demo.

---

## Acceptance criteria

- [ ] `/members` lists every member with name, email, role and joined date; the current user is marked "You".
- [ ] An **owner** can promote a member to admin, demote an admin, and remove anyone but themselves.
- [ ] An **admin** can promote/demote members, and cannot touch an owner's role or membership.
- [ ] An **admin** cannot grant the owner role — the option is absent *and* the action rejects it if called directly.
- [ ] Nobody can change or remove their own membership.
- [ ] The last owner cannot be demoted or removed; the error names the reason.
- [ ] A **member** sees the list with no actions column, and calling either action directly returns `{ ok: false }`.
- [ ] Passing a `memberId` from a different org is rejected.
- [ ] A removed member's next request redirects to `/onboarding` (feature 04's stale-org check) rather than showing the board.
- [ ] Cards assigned to a removed member remain on the board, unassigned.
- [ ] Removal asks for confirmation and names the person.
- [ ] An org of one shows a sensible empty state pointing at inviting people.

---

## Out of scope

Inviting anyone — feature 09. Leaving an organisation voluntarily, transferring ownership, deleting an organisation, per-member profile pages, pagination beyond the first 100 members.

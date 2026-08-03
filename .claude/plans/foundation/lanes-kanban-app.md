# Lanes — a collaborative Kanban board

## Context

Leon wants a Trello-style Kanban app **for a YouTube demo**, so the guiding constraint is *demonstrable, not exhaustive*. It has to show real multi-tenancy (several organisations, roles that actually restrict things, inviting a stranger by link) and a satisfying drag-and-drop board — and nothing beyond that. Every feature below has to earn its screen time; anything that would need explaining on camera without doing visible work has been cut.

Decisions already made:

- **One board per organisation.** The org *is* the board — there is no `board` table and no board picker.
- **No teams.** Orgs + roles only. One less concept to explain.
- **Open shareable invite link.** Copy a link, open incognito, sign up, you're in. Best thing to film.
- **Postgres in Docker.** Docker is installed and running on this machine (v29.6.1).

Scaffolded into `C:\tutorial\claude-connector`, which is empty. Stack is fixed by the skill: Next.js + TypeScript + Tailwind + shadcn/ui + Drizzle + Better Auth.

> **Name:** I'm calling it **Lanes**. Say the word if you'd rather it were something else — it's a find-and-replace before anything is built.

## What it does

**Remembers:** organisations, their members and roles, invite links, lists (columns), and cards.

**You can:** sign up, create an org, generate an invite link, join someone else's org from a link, add/rename/delete lists, add cards, edit a card (title, description, assignee, due date), drag cards within and between lists, remove members and change their roles, and switch between orgs you belong to.

**Roles** — Better Auth's three built-ins, no custom access-control code:

| | Owner | Admin | Member |
| --- | --- | --- | --- |
| View board, create/edit/move/delete cards | ✅ | ✅ | ✅ |
| Create/rename/delete lists | ✅ | ✅ | ❌ |
| Generate & revoke invite links | ✅ | ✅ | ❌ |
| Remove members, change roles | ✅ | ✅ | ❌ |
| Rename or delete the organisation | ✅ | ❌ | ❌ |

**Explicitly not in version one:** labels, comments, file attachments, checklists, card archive, activity feed, live/websocket updates, email sending, payments, AI. Each is additive later.

## Architecture

### Data model

Better Auth's CLI generates `user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`. Hand-written tables in `src/lib/db/schema.ts` — just three:

```
list        id, organizationId → organization.id (cascade), name, position (real), createdAt
card        id, listId → list.id (cascade), title, description, assigneeId → user.id (set null),
            dueDate, position (real), createdAt
inviteLink  id, organizationId (cascade), token (unique), role, createdBy,
            expiresAt, revokedAt, createdAt
```

`list.organizationId` is what makes the org the board. Two rules that every query must follow: **lists are always filtered by the active org id**, and **cards are only ever reached through a list already proven to belong to that org**.

### Ordering (the drag-and-drop bit)

`position` is a float. Dropping a card computes the midpoint between its new neighbours (`(prev + next) / 2`; `next - 1` at the head, `prev + 1` at the tail), so a drop is **one UPDATE of one row** — no reindexing the column. Ties are broken by `createdAt`. This is the simplest correct approach and it demos well.

### Permissions

One helper, `src/lib/authz.ts`, used by every server action — the security boundary, not the UI:

```ts
requireOrg()              // → { session, orgId, role }; redirects if signed out / no active org
requireRole("admin")      // → same, but throws unless role is owner or admin
```

Server components read the session in `src/app/(app)/layout.tsx` per `references/pages.md`; middleware is at most an optimistic redirect, never the check. The UI hides admin controls from Members *and* the action rejects them anyway.

### Multi-org

Better Auth's session carries `activeOrganizationId`. A `databaseHooks.session.create.before` hook sets it to the user's first membership on sign-in, so people land somewhere sensible. The header has an org switcher calling `authClient.organization.setActive()`.

### Invite links

Better Auth's native `invitation` is email-tied, which isn't what we want, so the open link is our own small table. `/join/[token]` looks the token up, checks `revokedAt`/`expiresAt`, and:

- signed out → send to sign-up, carry the token through, join on return
- signed in and already a member → straight to the board
- otherwise → `auth.api.addMember()` with the link's role, set active org, land on the board

## Build order

Each step follows the matching skill reference and finishes with its **Verify** section.

1. **Base project** (`references/stack.md`) — `create-next-app` into `.` (never a subfolder), `npm pkg set name=lanes`, shadcn init.
2. **Postgres + Drizzle** (`references/database.md`, Postgres branch) — `docker-compose.yml`, `POSTGRES_URL` in `.env`, `db:up`/`db:generate`/`db:migrate`/`db:studio` scripts. **Never `drizzle-kit push`** — `db:push` stays out of `package.json` entirely.
3. **Auth** (`references/auth.md`) — Better Auth, email + password, plus the `organization()` plugin server-side and `organizationClient()` on the client. Generate tables with the Better Auth CLI (never hand-written), then `db:generate` + `db:migrate`. `/sign-in`, `/sign-up`.
4. **App schema** — the three tables above, then `db:generate` + `db:migrate` again. Read the generated SQL before applying it.
5. **Onboarding** — `/onboarding` creates the first org. New orgs get starter lists **To Do / Doing / Done**, so the board is never blank on camera.
6. **The board** — `/board`, dnd-kit (`@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`), server actions for every mutation, optimistic local state on drop so dragging never feels laggy.
7. **Members & invites** — `/members` and `/join/[token]`.
8. **Landing page** (`references/pages.md`) — real front door: header, hero, three concrete capabilities, footer. **No invented testimonials, logos, ratings, or user counts.**

### Files that matter

```
src/lib/db/schema.ts            list, card, inviteLink + re-export of auth-schema
src/lib/auth.ts                 betterAuth + organization plugin + session hook
src/lib/authz.ts                requireOrg / requireRole
src/app/(app)/layout.tsx        server session check, header, org switcher
src/app/(app)/board/page.tsx    lists + cards for the active org
src/components/board/           Board / List / Card / DndContext wiring
src/app/(app)/board/actions.ts  card + list server actions (all call requireOrg/requireRole)
src/app/(app)/members/          members page + invite link actions
src/app/join/[token]/page.tsx   accept an invite link
src/app/page.tsx                landing page
```

### Look

Cool, slightly technical, not Trello-blue: one `--primary` set in `globals.css`, `--radius: 0.5rem`, tighter neutral greys, `next/font/google` for something cleaner than the default. Set once in CSS variables, never scattered through components. Checked in light **and** dark mode and at a narrow viewport.

## Verification

Run end to end before hand-off:

1. `pnpm db:up && pnpm db:migrate && pnpm dev` — starts clean, `/` renders.
2. `drizzle/` contains real migration files and no schema was ever pushed.
3. Sign up as user A → onboarding → create "Acme" → board shows To Do / Doing / Done.
4. Add cards, drag within a list and between lists, **hard-refresh — the order holds**.
5. Members page → generate a Member invite link → copy it.
6. **Incognito window** → open the link → sign up as user B → lands on Acme's board with A's cards.
7. As user B (Member): no invite/remove/list controls in the UI, and calling the admin action directly is rejected server-side.
8. User A creates a second org "Beta Co" → switcher works → Beta Co's board is empty; **no cards leak between orgs**.
9. Signed out, `/board` and `/members` redirect to `/sign-in`.
10. Revoke an invite link → the URL stops working.
11. Delete `.env` values → the app still boots and says what's missing instead of crashing.

## Hand-off

Closing summary in plain language: `pnpm db:up` then `pnpm dev` to start, what each `.env` entry is for, and that going to production means pointing `POSTGRES_URL` at a hosted Postgres and setting `BETTER_AUTH_URL` — a setting on the host, not a code change.

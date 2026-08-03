# Lanes — Implementation Plan

Companion to [`lanes-kanban-app.md`](./lanes-kanban-app.md), which holds the *why*. This file holds the *how*: build order, shared conventions, and the contract every feature file follows.

The work is split into ten features under [`features/`](./features/). Each is independently implementable and independently verifiable — you can stop after any one of them and still have an app that boots.

---

## Feature index

| # | Feature | Delivers | Depends on |
| --- | --- | --- | --- |
| 01 | [Project foundation](./features/01-project-foundation.md) | Next.js + TS + Tailwind + shadcn, `.env` | — |
| 02 | [Database setup](./features/02-database-setup.md) | Postgres in Docker, Drizzle, migration workflow | 01 |
| 03 | [Authentication](./features/03-authentication.md) | Better Auth email+password, sign-in/sign-up | 02 |
| 04 | [Organisations & roles](./features/04-organisations-and-roles.md) | Org plugin, active org, switcher, onboarding, `authz.ts`, app shell | 03 |
| 05 | [Board data model](./features/05-board-data-model.md) | `list` + `card` tables, ordering maths, queries | 04 |
| 06 | [Kanban board & drag-drop](./features/06-kanban-board-and-drag-drop.md) | The board, dnd-kit, list/card actions | 05 |
| 07 | [Card details](./features/07-card-details.md) | Card dialog: description, assignee, due date | 06 |
| 08 | [Members management](./features/08-members-management.md) | `/members`, role changes, removal | 04 |
| 09 | [Invite links](./features/09-invite-links.md) | `inviteLink` table, generate/revoke, `/join/[token]` | 08 |
| 10 | [Landing page & theme](./features/10-landing-page-and-theme.md) | Front door, visual identity, empty states | 06 |

### Dependency graph

```
01 ─ 02 ─ 03 ─ 04 ─┬─ 05 ─ 06 ─┬─ 07
                   │           └─ 10
                   └─ 08 ─ 09
```

Build in numeric order. 08/09 could be done before 05–07 if you'd rather demo invites first, but the board is the more fragile half — do it while you have the most patience.

---

## Shared conventions

Every feature is written assuming these. They are not repeated in each file.

### The schema workflow — every single time

```bash
pnpm db:generate   # writes reviewable SQL into ./drizzle
# read the generated file
pnpm db:migrate    # applies it
```

**Never `drizzle-kit push`.** `db:push` is deliberately absent from `package.json` so it isn't within reach. Read what `db:generate` produced before applying it — Drizzle cannot always tell a rename from a drop-plus-add, and a `DROP COLUMN` you didn't intend is obvious in the file and invisible if you skip it. Commit `drizzle/`; it is source code.

Features 03, 04, 05 and 09 each add tables, so this cycle runs four times.

### Authorization is server-side, always

Every server action and every page that touches org data starts with `requireOrg()` or `requireRole("admin")` from `src/lib/authz.ts` (feature 04). Hiding a button is a courtesy to the user; the action rejecting the call is the actual boundary. Middleware, if used at all, is an optimistic redirect to avoid a flash of dashboard — never the check.

**The two tenancy rules, restated because every query has to obey them:**

1. Lists are always filtered by the active org id.
2. Cards are only ever reached through a list already proven to belong to that org.

A card mutation that trusts a `cardId` from the client without re-deriving its org is a cross-tenant hole. There are no exceptions in this codebase.

### Server action shape

Actions return a discriminated result rather than throwing at the UI:

```ts
type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };
```

Throw only for genuine programmer error. Authorization failures return `{ ok: false, error: "..." }` (or `redirect()` for whole pages). After a successful mutation, call `revalidatePath("/board")` so server components re-read.

### Next.js 16 specifics

`headers()`, `cookies()`, `params` and `searchParams` are all **async**:

```ts
const session = await auth.api.getSession({ headers: await headers() });
const { token } = await params;
```

### File layout

```
src/
├── app/
│   ├── (app)/              # signed-in shell — layout does the session check
│   │   ├── board/          # page.tsx + actions.ts
│   │   └── members/        # page.tsx + actions.ts
│   ├── join/[token]/       # invite acceptance (must be reachable signed out)
│   ├── onboarding/
│   ├── sign-in/  sign-up/
│   ├── api/auth/[...all]/
│   └── page.tsx            # landing
├── components/
│   ├── board/              # Board, ListColumn, CardTile, CardDialog
│   └── ui/                 # shadcn — never hand-edit beyond theming
└── lib/
    ├── db/                 # index.ts, schema.ts, auth-schema.ts (generated)
    ├── auth.ts  auth-client.ts  authz.ts
    ├── board.ts            # queries
    └── ordering.ts         # position maths
```

### Environment variables

| Key | Set in | Purpose | Missing behaviour |
| --- | --- | --- | --- |
| `POSTGRES_URL` | 02 | Database connection | App boots, shows a setup notice, does not crash |
| `BETTER_AUTH_SECRET` | 03 | Signs sessions | Auth disabled with a friendly notice |
| `BETTER_AUTH_URL` | 03 | Base URL for auth callbacks | Defaults to `http://localhost:3000` |

Invite URLs are built client-side from `window.location.origin`, so there is no extra env var to keep in sync.

### Naming

The app is **Lanes**; the package is `lanes`. Nothing visible to a user says "Item", "Untitled", "Welcome to Next.js", or contains lorem ipsum. Nothing anywhere fabricates testimonials, logos, ratings, or user counts.

---

## Pinned versions

Checked 2026-08-03. Install without pinning (`pnpm add better-auth`) — these are recorded so that if something behaves unexpectedly you know what the plan was written against.

| Package | Version |
| --- | --- |
| `next` | 16.2.12 |
| `better-auth` | 1.6.25 |
| `drizzle-orm` / `drizzle-kit` | 0.45.2 / 0.31.10 |
| `@dnd-kit/core` | 6.3.1 |
| `@dnd-kit/sortable` | 10.0.0 |
| `@dnd-kit/utilities` | 3.2.2 |

Two API details are flagged **VERIFY** inside features 04 and 09 — server-side equivalents of Better Auth client methods whose exact names should be confirmed against the installed version's types rather than trusted from this document. If a documented command fails because a tool changed, check the official docs, use the current equivalent, and note it here.

---

## Definition of done

The app is finished when the demo below can be filmed start to finish without a cut.

### Demo script

1. `pnpm db:up && pnpm dev` — landing page explains what Lanes is.
2. Sign up as **you@demo.test** → onboarding → create org **Acme** → board opens with To Do / Doing / Done.
3. Add three cards. Open one, set a description, assign it to yourself, give it a due date.
4. Drag a card within a list, then across to another list. **Hard-refresh — it stayed put.**
5. Members → generate a Member invite link → copy.
6. **Incognito** → paste link → sign up as **sam@demo.test** → lands on Acme's board, sees your cards.
7. As Sam: no invite button, no remove-member button, no add-list button.
8. Back as you: change Sam to Admin, then remove Sam.
9. Create a second org **Beta Co** → switcher → empty board, none of Acme's cards.
10. Sign out → `/board` bounces to sign-in.

### Non-negotiables

- [ ] `drizzle/` holds real migration files; `drizzle-kit push` was never run.
- [ ] Every server action calls `requireOrg`/`requireRole` as its first statement.
- [ ] No card, list, or member from one org is reachable from another — verified with two orgs, not assumed.
- [ ] A Member calling an admin-only action directly is rejected by the server, not just hidden in the UI.
- [ ] Every list has an empty state that reads as intentional.
- [ ] Correct in light and dark mode, and at a 375px viewport.
- [ ] With `.env` values removed the app still starts and explains what's missing.

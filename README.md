# Lanes

A shared Kanban board for your team. Create an organisation, invite people with a
link, and move work across the board together.

One board per organisation — the org *is* the board. There is no board picker to
explain, and switching orgs switches the board.

## Running it

Docker Desktop needs to be running.

```bash
pnpm install
pnpm db:up        # Postgres 17 in Docker
pnpm db:migrate   # apply the migrations in ./drizzle
pnpm dev          # http://localhost:3000
```

Sign up, name your first organisation, and the board opens with To Do / Doing /
Done already in place.

## Environment

`.env` at the project root:

| Key | What it's for | If it's missing |
| --- | --- | --- |
| `POSTGRES_URL` | Database connection. Matches `docker-compose.yml`. | The app still boots and says what to add. |
| `BETTER_AUTH_SECRET` | Signs session cookies. Any 32 random bytes. | Same — a notice, not a stack trace. |
| `BETTER_AUTH_URL` | Base URL for auth callbacks. | Defaults to `http://localhost:3000`. |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Invite URLs are built from `window.location.origin`, so there is no app-URL
variable to keep in sync.

## Scripts

| Script | Does |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build` / `pnpm start` | Production build and serve |
| `pnpm db:up` / `pnpm db:down` | Start / stop Postgres |
| `pnpm db:generate` | Write a SQL migration into `drizzle/` from the schema |
| `pnpm db:migrate` | Apply pending migrations |
| `pnpm db:studio` | Browse the database |
| `pnpm verify:board` | Check the ordering maths, tenancy guards and cascades against a real database |

**There is no `db:push`, deliberately.** `drizzle-kit push` diffs the schema
straight onto the database and leaves no artefact, so the project gets no
migration history and the first destructive diff drops a column silently. The
cycle is always `db:generate` → read the SQL → `db:migrate`, and `drizzle/` is
committed source code.

## How it fits together

```
src/
├── app/
│   ├── (app)/           signed-in shell — layout.tsx does the session check
│   │   ├── board/       page.tsx + actions.ts
│   │   └── members/     page.tsx + actions.ts + invite-actions.ts
│   ├── join/[token]/    invite acceptance — outside (app), works signed out
│   ├── onboarding/      creates an organisation, seeds its starter lists
│   ├── sign-in/ sign-up/
│   └── page.tsx         landing page
├── components/board/    Board, ListColumn, CardTile, CardDialog
└── lib/
    ├── authz.ts         requireOrg / requireRole / can — the security boundary
    ├── board.ts         queries, tenancy guards, position writes
    └── ordering.ts      position maths
```

**Authorization is server-side.** Every server action and every page that
touches org data starts with `requireOrg()`. Hiding a button is a courtesy; the
action rejecting the call is the boundary. Two rules every query obeys: lists
are always filtered by the active org id, and cards are only ever reached
through a list already proven to belong to that org.

**Ordering.** `position` is a float and a drop is one `UPDATE` of one row — the
midpoint between the card's new neighbours. Dropping repeatedly between the same
two cards eventually exhausts float64, so `needsRebalance` catches the closing
gap and rewrites that list's positions as clean multiples of 1000.

**Roles** are Better Auth's three built-ins:

| | Owner | Admin | Member |
| --- | --- | --- | --- |
| View board, create/edit/move/delete cards | ✅ | ✅ | ✅ |
| Create/rename/delete lists | ✅ | ✅ | ❌ |
| Generate & revoke invite links | ✅ | ✅ | ❌ |
| Remove members, change roles | ✅ | ✅ | ❌ |
| Rename or delete the organisation | ✅ | ❌ | ❌ |

## Deploying to Vercel

Nothing in the code changes. Docker Compose is a local convenience — you do not
deploy a container for Postgres.

**1. Get a hosted Postgres** (Neon, Supabase, Vercel Postgres — anything). Use
its **pooled** connection string, the one that goes through pgBouncer or an
equivalent pooler. Every warm serverless instance keeps its own connection pool,
and a direct connection string runs the database out of connections under load.

Providers hand you a URL ending in `?sslmode=require`. Change that to
`?sslmode=verify-full`. It is what `pg` already does with `require` today, and
writing it explicitly silences a deprecation warning that otherwise shows up in
your Vercel logs as an error on every cold start.

**2. Set the environment variables** in the Vercel project (Production and
Preview):

| Key | Value |
| --- | --- |
| `POSTGRES_URL` | The pooled connection string |
| `BETTER_AUTH_SECRET` | 32 random bytes, base64. Generate it once and keep it — rotating it signs everyone out |
| `BETTER_AUTH_URL` | Your production origin, e.g. `https://lanes.example.com` |

`BETTER_AUTH_URL` is optional on preview deployments: when it isn't set the app
falls back to `VERCEL_URL`, so each preview signs in against its own hostname.
Set it explicitly in Production so a custom domain is used rather than the
`*.vercel.app` one.

**3. Run the migrations against that database — this is the step people miss.**
Vercel does not run them for you, and the build deliberately doesn't either: a
build step that migrates races itself the moment two deploys overlap. Skip this
and the app deploys fine, then fails on the first sign-in with
`relation "user" does not exist` (Postgres error `42P01`), because the database
is reachable but empty.

Run it from your machine, pointing at the hosted database. Use the **direct**,
non-pooled connection string here — poolers in transaction mode break the DDL
and advisory locks that migrations rely on:

```powershell
# PowerShell
$env:POSTGRES_URL="postgresql://…direct-connection-string…"; pnpm db:migrate
```

```bash
# bash / zsh
POSTGRES_URL="postgresql://…direct-connection-string…" pnpm db:migrate
```

The variable set in the shell wins over `.env`, so this does not touch your
local database. Do it before the first deploy, and again after any deploy that
adds a migration.

Verify it worked:

```powershell
$env:POSTGRES_URL="postgresql://…direct-connection-string…"; pnpm db:studio
```

You should see `user`, `session`, `account`, `verification`, `organization`,
`member`, `invitation`, `list`, `card` and `invite_link`.

**4. Deploy.** No build-time database access is needed — every page is rendered
per request, so a build with no reachable database still succeeds.

If you set the environment variables *after* the first deploy, redeploy. Nothing
is baked into static HTML, but the running instances only pick up new variables
on a fresh deployment.

## Not in version one

Labels, comments, attachments, checklists, card archive, activity feed,
real-time updates, email delivery, payments. Two people on one board see each
other's changes on refresh, not live.

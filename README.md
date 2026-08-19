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
| `BETTER_AUTH_URL` | Base URL for auth callbacks, and the origin the MCP connector advertises. | Auth defaults to `http://localhost:3000`; **the MCP connector stops working** — see below. |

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
| `pnpm build` | Apply pending migrations, then build. Needs a reachable database |
| `pnpm start` | Serve the production build |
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
    ├── ordering.ts      position maths
    ├── services/        the rules — shared by the UI and the MCP server
    └── mcp/             tool definitions built on those services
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

## The MCP server / Claude connector

The app is also a remote MCP server at **`https://<your-domain>/mcp-server`**. Paste that
URL into Claude as a custom connector and it handles the rest: it registers
itself, sends you here to sign in and approve, and comes back with a token.

Every tool acts **as the signed-in user**. There is no service account and no way
to widen a grant: an agent is bound by the same role matrix as the browser,
because both call the same functions in `src/lib/services/`. A member's agent
cannot delete a list, for the same reason a member cannot.

### The pieces

| Path | What it is |
| --- | --- |
| `/mcp-server` | The MCP endpoint. Streamable HTTP, stateless JSON. Answers an unauthenticated call with `401` + `WWW-Authenticate`, which is how a client discovers where to log in. |
| `/.well-known/oauth-protected-resource/mcp-server` | RFC 9728. Says which authorization server guards `/mcp-server`. |
| `/.well-known/oauth-authorization-server/api/auth` | RFC 8414. Better Auth serves the same document under `/api/auth/…`; this is the path-inserted form a spec-compliant client tries first. |
| `/consent` | Where a human approves the request. |
| `/settings/connections` | Every connected client, and the button that cuts one off. |

Scopes: `board:read` gates the connection, `board:write` gates every tool that
changes anything — so a read-only grant still connects and still works.

### Before you deploy

**Set `BETTER_AUTH_URL` to your real domain.** OAuth binds each token to the exact
URL the client asked for, and the discovery document must advertise that same
string. Without it the app falls back to Vercel's per-deployment hostname, which
changes on every push — so a connector added against your custom domain gets an
identifier that doesn't match, and fails at discovery. `/settings/connections`
says so in red if you forget.

### Trying it without Claude

```bash
npx @modelcontextprotocol/inspector
```

Point it at `https://<your-domain>/mcp-server`, pick OAuth, and it will walk the
same flow. Locally, `http://localhost:3000/mcp-server` works too.

### Disconnecting

`/settings/connections` → **Disconnect** revokes the client's refresh tokens,
drops its stored access tokens and deletes the consent, so it has to ask again.
An access token already in flight is a signed JWT verified against the JWKS
without a database read, so it stays valid until it expires — within the hour.
Revoking the refresh token is what makes that hour the end of it.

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

`BETTER_AUTH_URL` is **required in Production** — not merely recommended. Sign-in
works without it, because the app falls back to `VERCEL_URL` and each preview
signs in against its own hostname. The MCP connector does not: OAuth binds every
token to the exact URL the client asked for, and `VERCEL_URL` is a different
hostname on every deploy, so a connector added against your custom domain would
be handed an identifier that never matches. Leave it unset on Preview if you
like; set it in Production.

**3. Migrations run themselves on deploy.** The `build` script is
`pnpm db:migrate && next build`, and Vercel runs your build script, so every
deployment applies any pending migration before the app is built. Nothing to
click, and no way to ship code whose migration you forgot to run.

Add one more environment variable for it:

| Key | Value |
| --- | --- |
| `POSTGRES_MIGRATE_URL` | The **direct**, non-pooled connection string |

Migrations need a direct connection — poolers in transaction mode don't support
the session-level locks and DDL they rely on — while the running app wants the
pooled one. `drizzle.config.ts` prefers `POSTGRES_MIGRATE_URL` and falls back to
`POSTGRES_URL`, which is why local development needs no extra setup.

Three consequences worth knowing:

- **A failed migration fails the deploy.** That is the point: you get a red
  build instead of a live app hitting `relation "user" does not exist`. It also
  means a database that is unreachable at build time blocks deploys.
- **Preview deployments migrate whatever database their variables point at.**
  Scope `POSTGRES_MIGRATE_URL` to Production only, or give previews their own
  database — otherwise a branch with a new migration reshapes production before
  it is merged.
- **Rolling back a deployment does not roll back its migration.** Additive
  migrations are safe; if you ever generate a destructive one, expect the
  previous version to break when it is rolled back onto the new schema.

To run migrations by hand instead — the first time, or to check what a
deployment will do — point the variable at the hosted database in your shell.
It wins over `.env`, so your local database is untouched:

```powershell
# PowerShell
$env:POSTGRES_MIGRATE_URL="postgresql://…direct-connection-string…"; pnpm db:migrate
```

```bash
# bash / zsh
POSTGRES_MIGRATE_URL="postgresql://…direct-connection-string…" pnpm db:migrate
```

Swap `db:migrate` for `db:studio` to look at the result. You should see `user`,
`session`, `account`, `verification`, `organization`, `member`, `invitation`,
`list`, `card` and `invite_link`.

**4. Deploy.** No page is prerendered — everything is rendered per request — so
the only build-time database access is the migration step above.

If you set the environment variables *after* the first deploy, redeploy. Nothing
is baked into static HTML, but the running instances only pick up new variables
on a fresh deployment.

## Not in version one

Labels, comments, attachments, checklists, card archive, activity feed,
real-time updates, email delivery, payments. Two people on one board see each
other's changes on refresh, not live.

On the connector: no per-organisation grant — a connection reaches every board
you're a member of, and a tool call picks between them with `organizationId`.
No MCP resources or prompts either; tools only.

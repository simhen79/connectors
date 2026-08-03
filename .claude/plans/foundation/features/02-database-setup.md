# 02 — Database setup

**Goal:** Postgres running in Docker locally, Drizzle wired to it, and a migration workflow that produces reviewable SQL files.

**Depends on:** 01. **Blocks:** 03 and everything after.

---

## Technical details

### Install

```bash
pnpm add drizzle-orm pg
pnpm add -D drizzle-kit @types/pg
```

### Docker

`docker-compose.yml` at the project root:

```yaml
services:
  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app
      POSTGRES_DB: app
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
```

Docker Desktop must be running — it is on this machine (v29.6.1). If `docker compose` fails with a daemon connection error, the fix is starting Docker Desktop, not debugging the app.

**If port 5432 is already taken** (a locally installed Postgres), map `"5433:5432"` instead and change the port in `POSTGRES_URL` to match. Worth checking before filming.

### Environment

Append to `.env`:

```
POSTGRES_URL=postgresql://app:app@localhost:5432/app
```

### Config

`drizzle.config.ts` at the project root:

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.POSTGRES_URL! },
});
```

If `db:generate` reports the URL is undefined, drizzle-kit isn't picking up `.env` — `pnpm add -D dotenv` and add `import "dotenv/config";` as the first line of the config. Next.js loads `.env` on its own, so this only ever affects the CLI.

`src/lib/db/index.ts`:

```ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
export const db = drizzle(pool, { schema });
```

Create `src/lib/db/schema.ts` now, even if it only holds a comment — `drizzle.config.ts` points at it and both later features append to it.

### Scripts

Add to `package.json`:

```json
"db:up": "docker compose up -d",
"db:down": "docker compose down",
"db:generate": "drizzle-kit generate",
"db:migrate": "drizzle-kit migrate",
"db:studio": "drizzle-kit studio"
```

**`db:push` is deliberately absent and must stay absent.** `push` diffs the schema straight onto the database leaving no artefact, so the project gets no migration history, production has no way to reproduce the schema, and the first destructive diff drops a column with real data in it. Migrations are the entire reason for using a migration tool.

### Missing-key degradation

Add `src/lib/env.ts` exporting `hasDatabase = Boolean(process.env.POSTGRES_URL)`. Pages that read data check it and render a short "Database not configured — add POSTGRES_URL to .env and run pnpm db:up" notice instead of throwing. The `Pool` constructor does not connect eagerly, so an absent URL only fails at query time — which is exactly where the guard belongs.

### Production note

Nothing in the code changes when deploying. Docker Compose is a local convenience; a deployed app points `POSTGRES_URL` at a hosted Postgres set in the host's environment. Say this at hand-off so nobody thinks they need to deploy a container.

---

## Acceptance criteria

- [ ] `pnpm db:up` starts the container; `docker ps` shows `postgres:17-alpine` healthy.
- [ ] `package.json` has `db:up`, `db:down`, `db:generate`, `db:migrate`, `db:studio` — and **no** `db:push`.
- [ ] With one throwaway table in `schema.ts`, `pnpm db:generate` writes a `.sql` file into `drizzle/` and `pnpm db:migrate` applies it without error.
- [ ] Inserting and reading one row through `db` succeeds (a one-off script or `pnpm db:studio` is fine).
- [ ] `pnpm db:studio` opens and lists the table.
- [ ] The throwaway table is removed afterwards, with the removal itself generated and migrated — not by hand-editing the migration or the database.
- [ ] With `POSTGRES_URL` commented out, `pnpm dev` still boots and the app shows the setup notice rather than a stack trace.
- [ ] `drizzle/` is committed, not git-ignored.

---

## Out of scope

Any application tables — auth tables come from the Better Auth CLI in 03, board tables in 05.

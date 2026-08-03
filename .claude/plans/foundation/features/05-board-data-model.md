# 05 — Board data model

**Goal:** The tables, ordering maths, and tenancy-safe queries the board runs on. No UI.

**Depends on:** 04. **Blocks:** 06.

---

## Technical details

### Schema — `src/lib/db/schema.ts`

```ts
import { pgTable, text, timestamp, doublePrecision, index } from "drizzle-orm/pg-core";
import { organization, user } from "./auth-schema";

export const list = pgTable("list", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  organizationId: text("organization_id").notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  position: doublePrecision("position").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("list_org_idx").on(t.organizationId)]);

export const card = pgTable("card", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  listId: text("list_id").notNull().references(() => list.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  assigneeId: text("assignee_id").references(() => user.id, { onDelete: "set null" }),
  dueDate: timestamp("due_date", { mode: "date" }),
  position: doublePrecision("position").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("card_list_idx").on(t.listId)]);
```

Notes on the choices:

- `list.organizationId` is what makes the org the board. There is no `board` table by design.
- **Cascade on `list.organizationId` and `card.listId`** — deleting an org or a list takes its contents with it, so there are no orphan rows to defend against.
- **`set null` on `assigneeId`** — removing someone from the org must not delete their cards. The card survives, unassigned.
- `description`, `assigneeId` and `dueDate` are nullable and unused until feature 07. Adding them now means one migration instead of two.

Then the usual cycle: `pnpm db:generate`, read the SQL, `pnpm db:migrate`.

### Ordering — `src/lib/ordering.ts`

```ts
export const POSITION_STEP = 1000;
const MIN_GAP = 0.0001;

export function positionBetween(prev?: number, next?: number): number {
  if (prev === undefined && next === undefined) return POSITION_STEP;
  if (prev === undefined) return next! - POSITION_STEP;
  if (next === undefined) return prev + POSITION_STEP;
  return (prev + next) / 2;
}

export function needsRebalance(prev?: number, next?: number): boolean {
  return prev !== undefined && next !== undefined && next - prev < MIN_GAP;
}
```

Midpoint insertion means a drop is **one UPDATE of one row** — no renumbering the column, which is what keeps dragging feeling instant.

The catch, and why `needsRebalance` exists: dropping repeatedly between the *same two* cards halves the gap each time, and float64 runs out of room after roughly fifty halvings. Then two cards share a position and the order goes non-deterministic. It's unlikely in a demo and trivial to prevent, so prevent it: when the gap closes, rewrite that list's positions as `(i + 1) * POSITION_STEP` in one transaction and recompute. `sortCards`/`sortLists` break ties on `createdAt` so even a collision stays stable rather than flickering.

### Queries — `src/lib/board.ts`

```ts
export async function getBoard(orgId: string) {
  const lists = await db.select().from(list)
    .where(eq(list.organizationId, orgId))
    .orderBy(asc(list.position), asc(list.createdAt));

  if (lists.length === 0) return [];

  const cards = await db.select().from(card)
    .where(inArray(card.listId, lists.map((l) => l.id)))
    .orderBy(asc(card.position), asc(card.createdAt));

  return lists.map((l) => ({ ...l, cards: cards.filter((c) => c.listId === l.id) }));
}
```

Two flat queries grouped in JS — no Drizzle `relations` config to set up, and the `inArray` is already scoped to lists proven to be in this org.

### Tenancy guards — the part that matters

Every card action receives a `cardId` from the browser, and the browser is not trustworthy. These two functions are the only sanctioned way to turn a client-supplied id into something safe to mutate:

```ts
export async function assertListInOrg(listId: string, orgId: string) {
  const [row] = await db.select().from(list)
    .where(and(eq(list.id, listId), eq(list.organizationId, orgId))).limit(1);
  if (!row) throw new Error("List not found");
  return row;
}

export async function assertCardInOrg(cardId: string, orgId: string) {
  const [row] = await db.select({ id: card.id, listId: card.listId })
    .from(card)
    .innerJoin(list, eq(card.listId, list.id))
    .where(and(eq(card.id, cardId), eq(list.organizationId, orgId)))
    .limit(1);
  if (!row) throw new Error("Card not found");
  return row;
}
```

Both deliberately say "not found" rather than "not allowed" — a message that distinguishes the two confirms the id exists in some other org.

### Starter lists

`seedStarterLists(orgId)` inserts **To Do / Doing / Done** at positions 1000/2000/3000. Call it from feature 04's `createOrganisation` action, immediately after the org is created — this is the deferred step 04 flagged. A new org must never open on an empty board on camera.

---

## Acceptance criteria

- [ ] `list` and `card` tables exist via a generated, reviewed migration; `drizzle-kit push` was not used.
- [ ] Creating a new organisation seeds To Do / Doing / Done, and `/board` for a brand-new org is not blank.
- [ ] `getBoard(orgId)` returns lists in position order, each with its cards in position order.
- [ ] `getBoard` for an org with no lists returns `[]` and does not throw on the `inArray`.
- [ ] `positionBetween` unit-checked at the four boundaries: empty list, insert at head, insert at tail, insert between.
- [ ] `assertCardInOrg` with a card id from a *different* org throws — verified with two real orgs, not assumed.
- [ ] Deleting an organisation removes its lists and cards (cascade), leaving no orphans.
- [ ] Deleting a user leaves their assigned cards intact with `assigneeId` null.
- [ ] Forcing two cards to within `MIN_GAP` triggers a rebalance and the list's positions come back as clean multiples of 1000.

---

## Out of scope

All UI and all server actions — feature 06. Labels, comments, attachments (cut from v1). The `inviteLink` table is feature 09.

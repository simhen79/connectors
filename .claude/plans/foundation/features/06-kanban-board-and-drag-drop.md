# 06 — Kanban board & drag-and-drop

**Goal:** The board itself. Lists as columns, cards inside them, dragging cards within and between lists, and the order surviving a refresh.

**Depends on:** 05. **Blocks:** 07, 10.

This is the headline of the demo and the most fragile part of the build. Expect to spend more time here than on any other feature.

---

## Technical details

### Install

```bash
pnpm add @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
pnpm dlx shadcn@latest add dropdown-menu sonner
```

### Structure

```
src/app/(app)/board/page.tsx       server: requireOrg → getBoard → <Board />
src/app/(app)/board/actions.ts     all mutations
src/components/board/board.tsx     client: DndContext, local state
src/components/board/list-column.tsx
src/components/board/card-tile.tsx
```

`page.tsx` stays a server component:

```tsx
const { orgId, role } = await requireOrg();
const lists = await getBoard(orgId);
return <Board lists={lists} canManageLists={can(role, "admin")} />;
```

### Server actions — `board/actions.ts`

Every one opens with `requireOrg()` and launders client ids through `assertListInOrg` / `assertCardInOrg` before touching anything. All return `ActionResult` and call `revalidatePath("/board")` on success.

| Action | Role | Notes |
| --- | --- | --- |
| `createCard(listId, title)` | member | Position = last card + `POSITION_STEP` |
| `moveCard(cardId, targetListId, targetIndex)` | member | See below |
| `updateCardTitle(cardId, title)` | member | |
| `deleteCard(cardId)` | member | |
| `createList(name)` | admin | Position = last list + `POSITION_STEP` |
| `renameList(listId, name)` | admin | |
| `deleteList(listId)` | admin | Cascade takes the cards; confirm in the UI first |

**`moveCard` takes an index, not a position.** The client sends *where* the card landed; the server decides *what number that means*:

```ts
const ctx = await requireOrg();
await assertCardInOrg(cardId, ctx.orgId);
await assertListInOrg(targetListId, ctx.orgId);

const siblings = (await db.select().from(card)
  .where(eq(card.listId, targetListId))
  .orderBy(asc(card.position), asc(card.createdAt)))
  .filter((c) => c.id !== cardId);          // exclude self for same-list moves

const prev = siblings[targetIndex - 1]?.position;
const next = siblings[targetIndex]?.position;
if (needsRebalance(prev, next)) { /* rebalance list, re-read, recompute */ }

await db.update(card)
  .set({ listId: targetListId, position: positionBetween(prev, next) })
  .where(eq(card.id, cardId));
```

Filtering self out is what makes a same-list reorder land on the index the user actually sees. Skipping it puts the card one slot off whenever it moves down within its own list — a bug that looks like "drag is janky" rather than "the index is wrong", so it's worth getting right the first time.

### DndContext

```tsx
const sensors = useSensors(
  useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
);

<DndContext
  sensors={sensors}
  collisionDetection={closestCorners}
  onDragStart={...} onDragOver={...} onDragEnd={...}
>
```

Three settings that are not optional:

- **`activationConstraint: { distance: 5 }`** — without it, a click to open a card registers as a drag and the card dialog never opens.
- **`closestCorners`** — the right strategy for multi-column kanban. `closestCenter` misjudges targets once columns differ in height, which they will the moment there's real content.
- **`KeyboardSensor` + `sortableKeyboardCoordinates`** — dnd-kit gives keyboard dragging and screen-reader announcements essentially free. Keep them.

### The three handlers

- **`onDragStart`** — record the active card so `DragOverlay` can render it.
- **`onDragOver`** — when the pointer crosses into a different column, move the card between columns *in local state*. This is what makes the gap open up under the cursor. Handle both cases: over another **card** (insert at that card's index) and over an empty **column** (append).
- **`onDragEnd`** — settle the final position in local state, read the resulting index, call `moveCard`. On failure, restore the snapshot taken in `onDragStart` and `toast.error(...)`.

### Columns and empty lists

Each column wraps its cards in `<SortableContext items={cardIds} strategy={verticalListSortingStrategy}>`, and the column body *also* takes `useDroppable({ id: list.id })`. Without that second droppable, **an empty column has no drop target and cards cannot be moved into it** — the single most common way this pattern is got wrong.

Cards use `useSortable({ id: card.id })`; apply `transform`/`transition` via `CSS.Transform.toString`, and dim the original (`opacity-40`) while dragging.

### DragOverlay

Render the dragged card inside `<DragOverlay>`. Columns scroll, so a card dragged with only in-flow transforms gets clipped at the column edge. The overlay escapes that.

### Local state and the server

The board keeps `useState` seeded from props for instant feedback, so `revalidatePath` results have to be re-synced:

```tsx
useEffect(() => { setLists(props.lists); }, [props.lists]);
```

The server stays the source of truth; local state is a temporary optimistic overlay. Skip this and the board silently drifts from the database after the first refresh.

### Interaction details

- **Add card:** an inline "+ Add a card" at the bottom of each column that becomes a textarea. Enter submits, Escape cancels, and it stays open for a second card.
- **Add list:** a trailing "+ Add list" column, admins only.
- **Card menu:** the `⋯` on hover → Delete (and Rename, until feature 07's dialog supersedes it).
- **List menu:** header `⋯` → Rename, Delete. Deleting a non-empty list confirms first and names the card count.
- **Empty states:** an empty column reads "No cards yet"; a board with no lists reads "Add your first list" for admins and "No lists yet — an admin can add one" for members.
- **Members** see no add-list, rename-list or delete-list controls. The actions reject them regardless.
- **Layout:** columns in a horizontal scroller, fixed column width (~280px), each column scrolling vertically. On a narrow viewport columns stay side-by-side and the board scrolls horizontally — that is the Trello behaviour and it's fine on a phone.

---

## Acceptance criteria

- [ ] `/board` shows the active org's lists as columns with their cards in order.
- [ ] A card can be dragged to a new position **within** its list and stays there after a hard refresh.
- [ ] A card can be dragged **to another list** and stays there after a hard refresh.
- [ ] A card can be dropped into an **empty** list.
- [ ] Dragging a card **downward within its own list** lands exactly where it was dropped — no off-by-one.
- [ ] Clicking a card does **not** start a drag.
- [ ] The dragged card is visible outside its column while dragging (not clipped).
- [ ] Fifty consecutive drops between the same two cards do not corrupt the order (rebalance fires).
- [ ] Adding a card via Enter appends it to the bottom and clears the input for the next one.
- [ ] Deleting a list deletes its cards and no orphan rows remain.
- [ ] Signed in as a **Member**: no add/rename/delete list controls, and invoking `createList` directly returns `{ ok: false }`.
- [ ] A card id from another org passed to `moveCard` is rejected.
- [ ] Two orgs, side by side: neither board shows the other's cards.
- [ ] Keyboard: tab to a card, Space to lift, arrows to move, Space to drop.
- [ ] Empty column and empty board states read as intentional.
- [ ] Usable at a 375px viewport.

---

## Out of scope

The card detail dialog — description, assignee, due date — is feature 07. Reordering *lists* by drag (v1 reorders lists only by their position value; adding it later is the same `SortableContext` pattern one level up). Real-time multi-user updates: two people on one board see each other's changes on refresh, not live. Labels, comments, attachments.

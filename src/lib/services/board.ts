import "server-only";

import { and, asc, desc, eq, ilike, inArray, isNull, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { card, list, user, type List } from "@/lib/db/schema";
import { can, type OrgContext } from "@/lib/authz";
import { assertCardInOrg, assertListInOrg, isOrgMember, placeCardAt } from "@/lib/board";
import { toDateInputValue } from "@/lib/due-date";
import { POSITION_STEP } from "@/lib/ordering";
import { fail, failure, ok, type Result } from "@/lib/services/result";

const ADMIN_ONLY = "Only owners and admins can change lists.";

/**
 * The board as something other than a rendering tree: every card carries the
 * name of the list it is in and the person it is assigned to, because a caller
 * that only gets ids has to ask three more questions before it can say
 * anything useful about what it found.
 */
export type CardView = {
  id: string;
  listId: string;
  listName: string;
  title: string;
  description: string | null;
  assignee: { userId: string; name: string; email: string } | null;
  /** `YYYY-MM-DD`, or null when the card has no due date. */
  dueDate: string | null;
  /** Zero-based slot within its list — the number `move_card` takes. */
  index: number;
  createdAt: string;
};

export type ListView = {
  id: string;
  name: string;
  index: number;
  cardCount: number;
};

export type BoardView = {
  organizationId: string;
  lists: (ListView & { cards: CardView[] })[];
};

/* --------------------------------------------------------------- reads ---- */

/** One row of the card-joined-to-assignee query, before it becomes a CardView. */
type CardRow = {
  id: string;
  listId: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  createdAt: Date;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeEmail: string | null;
};

/** One query for the lists, one for the cards, joined to their assignees. */
async function loadBoard(orgId: string): Promise<{ lists: List[]; cards: CardRow[] }> {
  const lists = await db
    .select()
    .from(list)
    .where(eq(list.organizationId, orgId))
    .orderBy(asc(list.position), asc(list.createdAt));

  if (lists.length === 0) return { lists, cards: [] };

  const cards = await db
    .select({
      id: card.id,
      listId: card.listId,
      title: card.title,
      description: card.description,
      dueDate: card.dueDate,
      createdAt: card.createdAt,
      assigneeId: card.assigneeId,
      assigneeName: user.name,
      assigneeEmail: user.email,
    })
    .from(card)
    .leftJoin(user, eq(user.id, card.assigneeId))
    .where(
      inArray(
        card.listId,
        lists.map((l) => l.id),
      ),
    )
    .orderBy(asc(card.position), asc(card.createdAt));

  return { lists, cards };
}

function toCardView(row: CardRow, listName: string, index: number): CardView {
  return {
    id: row.id,
    listId: row.listId,
    listName,
    title: row.title,
    description: row.description,
    assignee:
      row.assigneeId && row.assigneeName && row.assigneeEmail
        ? { userId: row.assigneeId, name: row.assigneeName, email: row.assigneeEmail }
        : null,
    dueDate: row.dueDate ? toDateInputValue(row.dueDate) : null,
    index,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function readBoard(ctx: OrgContext): Promise<Result<BoardView>> {
  const { lists, cards } = await loadBoard(ctx.orgId);

  return ok({
    organizationId: ctx.orgId,
    lists: lists.map((l, listIndex) => {
      const own = cards.filter((c) => c.listId === l.id);
      return {
        id: l.id,
        name: l.name,
        index: listIndex,
        cardCount: own.length,
        cards: own.map((c, index) => toCardView(c, l.name, index)),
      };
    }),
  });
}

export async function readCard(ctx: OrgContext, cardId: string): Promise<Result<CardView>> {
  try {
    await assertCardInOrg(cardId, ctx.orgId);
  } catch (error) {
    return failure(error, "Could not read the card.");
  }

  // Re-deriving the whole board is what makes `index` truthful — a card's slot
  // is a property of its siblings, not of the row.
  const board = await readBoard(ctx);
  if (!board.ok) return board;

  const found = board.data.lists.flatMap((l) => l.cards).find((c) => c.id === cardId);
  return found ? ok(found) : fail("Card not found");
}

export type CardSearch = {
  /** Matched case-insensitively against title and description. */
  query?: string;
  listId?: string;
  /** A user id, or "unassigned" for cards nobody owns. */
  assigneeId?: string;
  /** `YYYY-MM-DD` — cards due on or before this date. */
  dueBefore?: string;
  limit?: number;
};

export async function searchCards(
  ctx: OrgContext,
  search: CardSearch,
): Promise<Result<CardView[]>> {
  const filters: SQL[] = [eq(list.organizationId, ctx.orgId)];

  if (search.query) {
    const like = `%${search.query}%`;
    // `!` is safe: `or` only returns undefined for an empty argument list.
    filters.push(or(ilike(card.title, like), ilike(card.description, like))!);
  }
  if (search.listId) filters.push(eq(list.id, search.listId));
  if (search.assigneeId === "unassigned") filters.push(isNull(card.assigneeId));
  else if (search.assigneeId) filters.push(eq(card.assigneeId, search.assigneeId));

  if (search.dueBefore) {
    const parsed = parseDueDate(search.dueBefore);
    if (!parsed) return fail("dueBefore isn't a valid YYYY-MM-DD date.");
    filters.push(lte(card.dueDate, parsed));
  }

  const rows = await db
    .select({
      id: card.id,
      listId: card.listId,
      listName: list.name,
      title: card.title,
      description: card.description,
      dueDate: card.dueDate,
      createdAt: card.createdAt,
      position: card.position,
      assigneeId: card.assigneeId,
      assigneeName: user.name,
      assigneeEmail: user.email,
    })
    .from(card)
    .innerJoin(list, eq(list.id, card.listId))
    .leftJoin(user, eq(user.id, card.assigneeId))
    .where(and(...filters))
    .orderBy(asc(list.position), asc(card.position))
    .limit(Math.min(search.limit ?? 50, 200));

  return ok(
    rows.map((row) => ({
      id: row.id,
      listId: row.listId,
      listName: row.listName,
      title: row.title,
      description: row.description,
      assignee:
        row.assigneeId && row.assigneeName && row.assigneeEmail
          ? { userId: row.assigneeId, name: row.assigneeName, email: row.assigneeEmail }
          : null,
      dueDate: row.dueDate ? toDateInputValue(row.dueDate) : null,
      // A filtered result set has no meaningful slot ordering; -1 says so
      // rather than inventing a number a caller might feed back to move_card.
      index: -1,
      createdAt: row.createdAt.toISOString(),
    })),
  );
}

/* --------------------------------------------------------------- cards ---- */

export type NewCard = {
  listId: string;
  title: string;
  description?: string | null;
  assigneeId?: string | null;
  dueDate?: string | null;
};

export async function addCard(ctx: OrgContext, input: NewCard): Promise<Result<CardView>> {
  const title = input.title.trim();
  if (!title) return fail("A card needs a title.");

  try {
    await assertListInOrg(input.listId, ctx.orgId);

    const [last] = await db
      .select({ position: card.position })
      .from(card)
      .where(eq(card.listId, input.listId))
      .orderBy(desc(card.position))
      .limit(1);

    const [created] = await db
      .insert(card)
      .values({
        listId: input.listId,
        title,
        position: last ? last.position + POSITION_STEP : POSITION_STEP,
      })
      .returning({ id: card.id });

    // The optional fields go through `changeCard` so the assignee check and the
    // date parsing live in exactly one place.
    const patch = pickPatch(input);
    if (patch) {
      const updated = await changeCard(ctx, created.id, patch);
      // The card exists either way; a rejected patch shouldn't read as though
      // nothing was created.
      if (!updated.ok) return updated;
      return updated;
    }

    return readCard(ctx, created.id);
  } catch (error) {
    return failure(error, "Could not add the card.");
  }
}

function pickPatch(input: NewCard): CardPatch | null {
  const patch: CardPatch = {};
  if (input.description !== undefined) patch.description = input.description;
  if (input.assigneeId !== undefined) patch.assigneeId = input.assigneeId;
  if (input.dueDate !== undefined) patch.dueDate = input.dueDate;
  return Object.keys(patch).length > 0 ? patch : null;
}

export type CardPatch = {
  title?: string;
  description?: string | null;
  assigneeId?: string | null;
  /** `YYYY-MM-DD`, or null to clear. */
  dueDate?: string | null;
};

/**
 * Any org member may edit any card — that is the collaborative model and it
 * matches the role matrix. There is no per-card ownership.
 */
export async function changeCard(
  ctx: OrgContext,
  cardId: string,
  patch: CardPatch,
): Promise<Result<CardView>> {
  try {
    await assertCardInOrg(cardId, ctx.orgId);

    const values: Partial<typeof card.$inferInsert> = {};

    if (patch.title !== undefined) {
      const trimmed = patch.title.trim();
      if (!trimmed) return fail("A card needs a title.");
      values.title = trimmed;
    }

    if (patch.description !== undefined) {
      const trimmed = patch.description?.trim() ?? "";
      // Empty means unset, not an empty string.
      values.description = trimmed === "" ? null : trimmed;
    }

    if (patch.assigneeId !== undefined) {
      if (patch.assigneeId === null) {
        values.assigneeId = null;
      } else {
        // The id arrives from a client. Without this check any user id in the
        // database could be assigned, putting a name and email from another org
        // onto the card face.
        if (!(await isOrgMember(patch.assigneeId, ctx.orgId))) {
          return fail("That person isn't a member of this organisation.");
        }
        values.assigneeId = patch.assigneeId;
      }
    }

    if (patch.dueDate !== undefined) {
      values.dueDate = patch.dueDate === null ? null : parseDueDate(patch.dueDate);
      if (patch.dueDate !== null && values.dueDate === null) {
        return fail("That date isn't valid. Use YYYY-MM-DD.");
      }
    }

    if (Object.keys(values).length > 0) {
      await db.update(card).set(values).where(eq(card.id, cardId));
    }

    return readCard(ctx, cardId);
  } catch (error) {
    return failure(error, "Could not save the card.");
  }
}

/**
 * Parses `YYYY-MM-DD` as local midnight. `new Date("2026-08-03")` parses as UTC,
 * which lands a day early for anyone west of Greenwich.
 */
function parseDueDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The caller says *where* the card landed; this decides *what number that
 * means*. Taking a position instead of an index would let a client write any
 * ordering it liked, and it keeps the maths in one place.
 */
export async function moveCard(
  ctx: OrgContext,
  cardId: string,
  targetListId: string,
  targetIndex: number,
): Promise<Result<CardView>> {
  try {
    await assertCardInOrg(cardId, ctx.orgId);
    await assertListInOrg(targetListId, ctx.orgId);

    await placeCardAt(cardId, targetListId, Math.max(0, targetIndex));

    return readCard(ctx, cardId);
  } catch (error) {
    return failure(error, "Could not move the card.");
  }
}

export async function deleteCard(ctx: OrgContext, cardId: string): Promise<Result<null>> {
  try {
    await assertCardInOrg(cardId, ctx.orgId);
    await db.delete(card).where(eq(card.id, cardId));
    return ok(null);
  } catch (error) {
    return failure(error, "Could not delete the card.");
  }
}

/* --------------------------------------------------------------- lists ---- */

export async function addList(ctx: OrgContext, name: string): Promise<Result<ListView>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  const trimmed = name.trim();
  if (!trimmed) return fail("A list needs a name.");

  try {
    const [last] = await db
      .select({ position: list.position })
      .from(list)
      .where(eq(list.organizationId, ctx.orgId))
      .orderBy(desc(list.position))
      .limit(1);

    const [created] = await db
      .insert(list)
      .values({
        organizationId: ctx.orgId,
        name: trimmed,
        position: last ? last.position + POSITION_STEP : POSITION_STEP,
      })
      .returning({ id: list.id, name: list.name });

    const { lists } = await loadBoard(ctx.orgId);

    return ok({
      id: created.id,
      name: created.name,
      index: lists.findIndex((l) => l.id === created.id),
      cardCount: 0,
    });
  } catch (error) {
    return failure(error, "Could not add the list.");
  }
}

export async function renameList(
  ctx: OrgContext,
  listId: string,
  name: string,
): Promise<Result<ListView>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  const trimmed = name.trim();
  if (!trimmed) return fail("A list needs a name.");

  try {
    await assertListInOrg(listId, ctx.orgId);
    await db.update(list).set({ name: trimmed }).where(eq(list.id, listId));

    const board = await readBoard(ctx);
    if (!board.ok) return board;

    const found = board.data.lists.find((l) => l.id === listId);
    return found
      ? ok({ id: found.id, name: found.name, index: found.index, cardCount: found.cardCount })
      : fail("List not found");
  } catch (error) {
    return failure(error, "Could not rename the list.");
  }
}

export async function deleteList(ctx: OrgContext, listId: string): Promise<Result<null>> {
  if (!can(ctx.role, "admin")) return fail(ADMIN_ONLY);

  try {
    await assertListInOrg(listId, ctx.orgId);
    // The cascade on card.listId takes the cards with it.
    await db.delete(list).where(eq(list.id, listId));
    return ok(null);
  } catch (error) {
    return failure(error, "Could not delete the list.");
  }
}

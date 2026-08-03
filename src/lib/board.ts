import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { card, list, member, type Card, type List } from "@/lib/db/schema";
import {
  needsRebalance,
  positionBetween,
  POSITION_STEP,
  rebalancedPositions,
} from "@/lib/ordering";

export type BoardList = List & { cards: Card[] };

/**
 * Two flat queries grouped in JS — no Drizzle `relations` config to set up, and
 * the `inArray` is already scoped to lists proven to be in this org.
 */
export async function getBoard(orgId: string): Promise<BoardList[]> {
  const lists = await db
    .select()
    .from(list)
    .where(eq(list.organizationId, orgId))
    .orderBy(asc(list.position), asc(list.createdAt));

  if (lists.length === 0) return [];

  const cards = await db
    .select()
    .from(card)
    .where(
      inArray(
        card.listId,
        lists.map((l) => l.id),
      ),
    )
    .orderBy(asc(card.position), asc(card.createdAt));

  return lists.map((l) => ({ ...l, cards: cards.filter((c) => c.listId === l.id) }));
}

/**
 * Every card action receives a `cardId` from the browser, and the browser is
 * not trustworthy. These two are the only sanctioned way to turn a
 * client-supplied id into something safe to mutate.
 *
 * Both say "not found" rather than "not allowed" on purpose — a message that
 * distinguishes the two confirms the id exists in some other org.
 */
export async function assertListInOrg(listId: string, orgId: string): Promise<List> {
  const [row] = await db
    .select()
    .from(list)
    .where(and(eq(list.id, listId), eq(list.organizationId, orgId)))
    .limit(1);

  if (!row) throw new Error("List not found");
  return row;
}

export async function assertCardInOrg(cardId: string, orgId: string) {
  const [row] = await db
    .select({ id: card.id, listId: card.listId })
    .from(card)
    .innerJoin(list, eq(card.listId, list.id))
    .where(and(eq(card.id, cardId), eq(list.organizationId, orgId)))
    .limit(1);

  if (!row) throw new Error("Card not found");
  return row;
}

/** True when the user is a member of this org — used to validate assignees. */
export async function isOrgMember(userId: string, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.userId, userId)))
    .limit(1);

  return Boolean(row);
}

/** A new org must never open on an empty board on camera. */
export async function seedStarterLists(orgId: string): Promise<void> {
  await db.insert(list).values(
    ["To Do", "Doing", "Done"].map((name, i) => ({
      organizationId: orgId,
      name,
      position: (i + 1) * POSITION_STEP,
    })),
  );
}

/**
 * Puts a card at `targetIndex` of `targetListId`, in one UPDATE of one row.
 *
 * The caller supplies an index, never a position — the browser says *where* the
 * card landed and this decides *what number that means*. Ids must already have
 * been laundered through the assert helpers above.
 */
export async function placeCardAt(
  cardId: string,
  targetListId: string,
  targetIndex: number,
): Promise<void> {
  const siblingsOf = async () =>
    (
      await db
        .select()
        .from(card)
        .where(eq(card.listId, targetListId))
        .orderBy(asc(card.position), asc(card.createdAt))
    )
      // Excluding self is what makes a same-list reorder land on the index the
      // user actually sees; without it a card moved down its own list lands one
      // slot short.
      .filter((c) => c.id !== cardId);

  let siblings = await siblingsOf();
  let prev = siblings[targetIndex - 1]?.position;
  let next = siblings[targetIndex]?.position;

  if (needsRebalance(prev, next)) {
    await rebalanceList(targetListId);
    siblings = await siblingsOf();
    prev = siblings[targetIndex - 1]?.position;
    next = siblings[targetIndex]?.position;
  }

  await db
    .update(card)
    .set({ listId: targetListId, position: positionBetween(prev, next) })
    .where(eq(card.id, cardId));
}

/**
 * Rewrites one list's card positions as clean multiples of POSITION_STEP.
 * Called when `needsRebalance` says two neighbours have closed the gap.
 */
export async function rebalanceList(listId: string): Promise<Card[]> {
  return db.transaction(async (tx) => {
    const cards = await tx
      .select()
      .from(card)
      .where(eq(card.listId, listId))
      .orderBy(asc(card.position), asc(card.createdAt));

    const positions = rebalancedPositions(cards.length);

    for (let i = 0; i < cards.length; i++) {
      await tx.update(card).set({ position: positions[i] }).where(eq(card.id, cards[i].id));
    }

    return cards.map((c, i) => ({ ...c, position: positions[i] }));
  });
}

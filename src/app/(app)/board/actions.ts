"use server";

import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { card, list } from "@/lib/db/schema";
import { can, requireOrg } from "@/lib/authz";
import { assertCardInOrg, assertListInOrg, isOrgMember, placeCardAt } from "@/lib/board";
import { POSITION_STEP } from "@/lib/ordering";
import type { ActionResult } from "@/lib/actions";

const ADMIN_ONLY = "Only owners and admins can change lists.";

function failure(error: unknown, fallback: string): ActionResult {
  return { ok: false, error: error instanceof Error ? error.message : fallback };
}

/* -------------------------------------------------------------- cards ---- */

export async function createCard(listId: string, title: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  const trimmed = title.trim();
  if (!trimmed) return { ok: false, error: "A card needs a title." };

  try {
    await assertListInOrg(listId, ctx.orgId);

    const [last] = await db
      .select({ position: card.position })
      .from(card)
      .where(eq(card.listId, listId))
      .orderBy(desc(card.position))
      .limit(1);

    await db.insert(card).values({
      listId,
      title: trimmed,
      position: last ? last.position + POSITION_STEP : POSITION_STEP,
    });

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not add the card.");
  }
}

/**
 * The client sends *where* the card landed; the server decides *what number
 * that means*. Taking a position from the browser would let it write any
 * ordering it liked, and taking an index keeps the maths in one place.
 */
export async function moveCard(
  cardId: string,
  targetListId: string,
  targetIndex: number,
): Promise<ActionResult> {
  const ctx = await requireOrg();

  try {
    await assertCardInOrg(cardId, ctx.orgId);
    await assertListInOrg(targetListId, ctx.orgId);

    await placeCardAt(cardId, targetListId, targetIndex);

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not move the card.");
  }
}

export async function updateCardTitle(cardId: string, title: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  const trimmed = title.trim();
  if (!trimmed) return { ok: false, error: "A card needs a title." };

  try {
    await assertCardInOrg(cardId, ctx.orgId);
    await db.update(card).set({ title: trimmed }).where(eq(card.id, cardId));

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not rename the card.");
  }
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
export async function updateCard(cardId: string, patch: CardPatch): Promise<ActionResult> {
  const ctx = await requireOrg();

  try {
    await assertCardInOrg(cardId, ctx.orgId);

    const values: Partial<typeof card.$inferInsert> = {};

    if (patch.title !== undefined) {
      const trimmed = patch.title.trim();
      if (!trimmed) return { ok: false, error: "A card needs a title." };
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
        // The id arrives from the client. Without this check any user id in the
        // database could be assigned, putting a name and email from another org
        // onto the card face.
        if (!(await isOrgMember(patch.assigneeId, ctx.orgId))) {
          return { ok: false, error: "That person isn't a member of this organisation." };
        }
        values.assigneeId = patch.assigneeId;
      }
    }

    if (patch.dueDate !== undefined) {
      values.dueDate = patch.dueDate === null ? null : parseDueDate(patch.dueDate);
      if (patch.dueDate !== null && values.dueDate === null) {
        return { ok: false, error: "That date isn't valid." };
      }
    }

    if (Object.keys(values).length === 0) return { ok: true };

    await db.update(card).set(values).where(eq(card.id, cardId));

    revalidatePath("/board");
    return { ok: true };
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

export async function deleteCard(cardId: string): Promise<ActionResult> {
  const ctx = await requireOrg();

  try {
    await assertCardInOrg(cardId, ctx.orgId);
    await db.delete(card).where(eq(card.id, cardId));

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not delete the card.");
  }
}

/* -------------------------------------------------------------- lists ---- */

export async function createList(name: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "A list needs a name." };

  try {
    const [last] = await db
      .select({ position: list.position })
      .from(list)
      .where(eq(list.organizationId, ctx.orgId))
      .orderBy(desc(list.position))
      .limit(1);

    await db.insert(list).values({
      organizationId: ctx.orgId,
      name: trimmed,
      position: last ? last.position + POSITION_STEP : POSITION_STEP,
    });

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not add the list.");
  }
}

export async function renameList(listId: string, name: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "A list needs a name." };

  try {
    await assertListInOrg(listId, ctx.orgId);
    await db.update(list).set({ name: trimmed }).where(eq(list.id, listId));

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not rename the list.");
  }
}

export async function deleteList(listId: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!can(ctx.role, "admin")) return { ok: false, error: ADMIN_ONLY };

  try {
    await assertListInOrg(listId, ctx.orgId);
    // The cascade on card.listId takes the cards with it.
    await db.delete(list).where(eq(list.id, listId));

    revalidatePath("/board");
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not delete the list.");
  }
}

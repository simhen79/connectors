"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/authz";
import type { ActionResult } from "@/lib/actions";
import type { Result } from "@/lib/services/result";
import * as board from "@/lib/services/board";

/**
 * These are the board's server actions and nothing more: authenticate, call the
 * service, revalidate. Every rule they used to hold — the role gates, the
 * assignee check, the ordering maths — now lives in `@/lib/services/board`,
 * because the MCP server calls the same functions on behalf of an agent and the
 * two must not be able to disagree about what a member is allowed to do.
 */
function toActionResult(result: Result<unknown>): ActionResult {
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

async function mutate(run: (ctx: Awaited<ReturnType<typeof requireOrg>>) => Promise<Result<unknown>>) {
  const ctx = await requireOrg();
  const result = await run(ctx);

  if (result.ok) revalidatePath("/board");
  return toActionResult(result);
}

/* -------------------------------------------------------------- cards ---- */

export async function createCard(listId: string, title: string): Promise<ActionResult> {
  return mutate((ctx) => board.addCard(ctx, { listId, title }));
}

export async function moveCard(
  cardId: string,
  targetListId: string,
  targetIndex: number,
): Promise<ActionResult> {
  return mutate((ctx) => board.moveCard(ctx, cardId, targetListId, targetIndex));
}

export async function updateCardTitle(cardId: string, title: string): Promise<ActionResult> {
  return mutate((ctx) => board.changeCard(ctx, cardId, { title }));
}

export type CardPatch = board.CardPatch;

export async function updateCard(cardId: string, patch: CardPatch): Promise<ActionResult> {
  return mutate((ctx) => board.changeCard(ctx, cardId, patch));
}

export async function deleteCard(cardId: string): Promise<ActionResult> {
  return mutate((ctx) => board.deleteCard(ctx, cardId));
}

/* -------------------------------------------------------------- lists ---- */

export async function createList(name: string): Promise<ActionResult> {
  return mutate((ctx) => board.addList(ctx, name));
}

export async function renameList(listId: string, name: string): Promise<ActionResult> {
  return mutate((ctx) => board.renameList(ctx, listId, name));
}

export async function deleteList(listId: string): Promise<ActionResult> {
  return mutate((ctx) => board.deleteList(ctx, listId));
}

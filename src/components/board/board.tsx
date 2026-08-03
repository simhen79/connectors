"use client";

import { useRef, useState } from "react";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import type { BoardList } from "@/lib/board";
import type { OrgMember } from "@/lib/services/members";
import type { Card } from "@/lib/db/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  createCard,
  createList,
  deleteCard,
  deleteList,
  moveCard,
  renameList,
} from "@/app/(app)/board/actions";
import { ListColumn } from "./list-column";
import { CardFace } from "./card-tile";
import { CardDialog } from "./card-dialog";

function findListIdByCard(lists: BoardList[], cardId: string): string | undefined {
  return lists.find((l) => l.cards.some((c) => c.id === cardId))?.id;
}

function findCard(lists: BoardList[], cardId: string): Card | undefined {
  for (const l of lists) {
    const found = l.cards.find((c) => c.id === cardId);
    if (found) return found;
  }
}

export function Board({
  lists: serverLists,
  members,
  canManageLists,
}: {
  lists: BoardList[];
  members: OrgMember[];
  canManageLists: boolean;
}) {
  // Local state gives instant feedback while dragging; the server stays the
  // source of truth, so re-sync whenever revalidatePath sends new props down.
  // Adjusting during render rather than in an effect means the board never
  // paints one frame of stale order after a mutation.
  const [lists, setLists] = useState(serverLists);
  const [syncedFrom, setSyncedFrom] = useState(serverLists);
  if (syncedFrom !== serverLists) {
    setSyncedFrom(serverLists);
    setLists(serverLists);
  }

  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const snapshot = useRef<BoardList[] | null>(null);

  const [addingList, setAddingList] = useState(false);
  const [listDraft, setListDraft] = useState("");
  const [pendingDelete, setPendingDelete] = useState<BoardList | null>(null);

  // One dialog driven by id, rather than mounting a dialog per card.
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const openCard = openCardId ? findCard(lists, openCardId) : undefined;
  const openCardList = openCardId
    ? lists.find((l) => l.cards.some((c) => c.id === openCardId))
    : undefined;

  const sensors = useSensors(
    // Without a distance threshold a click to open a card registers as a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function restore(message: string) {
    if (snapshot.current) setLists(snapshot.current);
    toast.error(message);
  }

  /* ------------------------------------------------------------ drag ---- */

  function onDragStart(event: DragStartEvent) {
    const card = findCard(lists, String(event.active.id));
    if (!card) return;
    snapshot.current = lists;
    setActiveCard(card);
  }

  /**
   * Crossing into another column moves the card there in local state, which is
   * what makes the gap open up under the cursor. Handles both landing on a card
   * and landing on an empty column.
   */
  function onDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    setLists((prev) => {
      const fromListId = findListIdByCard(prev, activeId);
      const overListId = findListIdByCard(prev, overId) ?? (prev.some((l) => l.id === overId) ? overId : undefined);
      if (!fromListId || !overListId || fromListId === overListId) return prev;

      const moving = findCard(prev, activeId);
      if (!moving) return prev;

      const target = prev.find((l) => l.id === overListId)!;
      const overCardIndex = target.cards.findIndex((c) => c.id === overId);
      const insertAt = overCardIndex === -1 ? target.cards.length : overCardIndex;

      return prev.map((l) => {
        if (l.id === fromListId) {
          return { ...l, cards: l.cards.filter((c) => c.id !== activeId) };
        }
        if (l.id === overListId) {
          const cards = [...l.cards];
          cards.splice(insertAt, 0, { ...moving, listId: overListId });
          return { ...l, cards };
        }
        return l;
      });
    });
  }

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveCard(null);

    if (!over) {
      snapshot.current = null;
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);

    // Settle the final order locally, then read the index back out of it.
    let settled = lists;
    const listId = findListIdByCard(lists, activeId);
    if (!listId) {
      snapshot.current = null;
      return;
    }

    const column = lists.find((l) => l.id === listId)!;
    const oldIndex = column.cards.findIndex((c) => c.id === activeId);
    const overIndex = column.cards.findIndex((c) => c.id === overId);
    const newIndex = overIndex === -1 ? column.cards.length - 1 : overIndex;

    if (oldIndex !== newIndex) {
      settled = lists.map((l) =>
        l.id === listId ? { ...l, cards: arrayMove(l.cards, oldIndex, newIndex) } : l,
      );
      setLists(settled);
    }

    const finalColumn = settled.find((l) => l.id === listId)!;
    const targetIndex = finalColumn.cards.findIndex((c) => c.id === activeId);

    const result = await moveCard(activeId, listId, targetIndex);
    if (!result.ok) restore(result.error);
    snapshot.current = null;
  }

  /* --------------------------------------------------------- actions ---- */

  async function handleAddCard(listId: string, title: string) {
    const result = await createCard(listId, title);
    if (!result.ok) toast.error(result.error);
  }

  async function handleDeleteCard(cardId: string) {
    setLists((prev) =>
      prev.map((l) => ({ ...l, cards: l.cards.filter((c) => c.id !== cardId) })),
    );
    const result = await deleteCard(cardId);
    if (!result.ok) toast.error(result.error);
  }

  async function handleRenameList(listId: string, name: string) {
    const result = await renameList(listId, name);
    if (!result.ok) toast.error(result.error);
  }

  async function handleConfirmDeleteList() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;

    const result = await deleteList(target.id);
    if (!result.ok) toast.error(result.error);
  }

  function requestDeleteList(target: BoardList) {
    if (target.cards.length === 0) {
      void deleteList(target.id).then((result) => {
        if (!result.ok) toast.error(result.error);
      });
      return;
    }
    setPendingDelete(target);
  }

  async function handleAddList() {
    const name = listDraft.trim();
    if (!name) return;
    setListDraft("");
    setAddingList(false);

    const result = await createList(name);
    if (!result.ok) toast.error(result.error);
  }

  /* ------------------------------------------------------------- ui ----- */

  if (lists.length === 0 && !addingList) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-lg font-medium">
          {canManageLists ? "Add your first list" : "No lists yet"}
        </h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          {canManageLists
            ? "Lists are the columns of your board — To Do, Doing, Done, or whatever suits the work."
            : "An admin can add one."}
        </p>
        {canManageLists && (
          <Button onClick={() => setAddingList(true)}>
            <Plus />
            Add list
          </Button>
        )}
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col overflow-hidden">
      <DndContext
        // Without an explicit id, dnd-kit numbers its screen-reader description
        // ids from a module counter that differs between the server and client
        // renders, and every card hydrates with a mismatch warning.
        id="board"
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
      >
        <div className="flex flex-1 items-start gap-4 overflow-x-auto p-4 sm:p-6">
          {lists.map((list) => (
            <ListColumn
              key={list.id}
              list={list}
              members={members}
              canManageLists={canManageLists}
              onAddCard={handleAddCard}
              onDeleteCard={handleDeleteCard}
              onOpenCard={setOpenCardId}
              onRenameList={handleRenameList}
              onDeleteList={requestDeleteList}
            />
          ))}

          {canManageLists && (
            <div className="w-[280px] shrink-0">
              {addingList ? (
                <div className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-2">
                  <Input
                    autoFocus
                    value={listDraft}
                    placeholder="List name"
                    aria-label="New list name"
                    onChange={(e) => setListDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleAddList();
                      if (e.key === "Escape") {
                        setListDraft("");
                        setAddingList(false);
                      }
                    }}
                  />
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={handleAddList}>
                      Add list
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setListDraft("");
                        setAddingList(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  className="w-full justify-start text-muted-foreground"
                  onClick={() => setAddingList(true)}
                >
                  <Plus />
                  Add list
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Columns scroll, so an in-flow transform would clip the dragged card. */}
        <DragOverlay>
          {activeCard ? (
            <div className="w-[264px] rotate-2">
              <CardFace
                card={activeCard}
                assignee={members.find((m) => m.userId === activeCard.assigneeId)}
                dragging
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <CardDialog
        card={openCard ?? null}
        listName={openCardList?.name ?? ""}
        members={members}
        onClose={() => setOpenCardId(null)}
        onDelete={handleDeleteCard}
      />

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{pendingDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.cards.length === 1
                ? "Its 1 card will be deleted too. This cannot be undone."
                : `Its ${pendingDelete?.cards.length} cards will be deleted too. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep list</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDeleteList}>Delete list</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

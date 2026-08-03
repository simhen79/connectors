"use client";

import { useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import type { BoardList } from "@/lib/board";
import type { OrgMember } from "@/lib/services/members";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { CardTile } from "./card-tile";

export function ListColumn({
  list,
  members,
  canManageLists,
  onAddCard,
  onDeleteCard,
  onOpenCard,
  onRenameList,
  onDeleteList,
}: {
  list: BoardList;
  members: OrgMember[];
  canManageLists: boolean;
  onAddCard: (listId: string, title: string) => void;
  onDeleteCard: (cardId: string) => void;
  onOpenCard: (cardId: string) => void;
  onRenameList: (listId: string, name: string) => void;
  onDeleteList: (list: BoardList) => void;
}) {
  // The column body is a droppable in its own right. Without this an empty
  // column has no drop target at all and cards cannot be moved into it.
  const { setNodeRef, isOver } = useDroppable({ id: list.id });

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(list.name);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function submitCard() {
    const title = draft.trim();
    if (!title) return;
    onAddCard(list.id, title);
    setDraft("");
    // Stays open, ready for the next card.
    textareaRef.current?.focus();
  }

  function submitRename() {
    const name = nameDraft.trim();
    setRenaming(false);
    if (!name || name === list.name) {
      setNameDraft(list.name);
      return;
    }
    onRenameList(list.id, name);
  }

  return (
    <section className="flex max-h-full w-[280px] shrink-0 flex-col rounded-xl border bg-muted/40">
      <header className="flex items-center gap-1 px-3 py-2.5">
        {renaming ? (
          <Input
            autoFocus
            value={nameDraft}
            aria-label="List name"
            className="h-7"
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={submitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitRename();
              if (e.key === "Escape") {
                setNameDraft(list.name);
                setRenaming(false);
              }
            }}
          />
        ) : (
          <>
            <h2 className="flex-1 truncate text-sm font-medium">{list.name}</h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {list.cards.length}
            </span>
          </>
        )}

        {canManageLists && !renaming && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${list.name}`}>
                  <MoreHorizontal />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => {
                  setNameDraft(list.name);
                  setRenaming(true);
                }}
              >
                <Pencil className="size-4" />
                Rename list
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onDeleteList(list)}>
                <Trash2 className="size-4" />
                Delete list
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div
        ref={setNodeRef}
        data-list-id={list.id}
        className={`flex-1 overflow-y-auto px-2 pb-2 ${isOver ? "bg-muted/60" : ""}`}
      >
        <SortableContext
          items={list.cards.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="flex flex-col gap-2">
            {list.cards.map((card) => (
              <CardTile
                key={card.id}
                card={card}
                assignee={members.find((m) => m.userId === card.assigneeId)}
                onDelete={() => onDeleteCard(card.id)}
                onOpen={() => onOpenCard(card.id)}
              />
            ))}
          </ul>
        </SortableContext>

        {list.cards.length === 0 && !adding && (
          <p className="px-1 py-6 text-center text-xs text-muted-foreground">No cards yet</p>
        )}

        {adding ? (
          <div className="mt-2 flex flex-col gap-2">
            <textarea
              ref={textareaRef}
              autoFocus
              rows={2}
              value={draft}
              placeholder="What needs doing?"
              aria-label={`New card in ${list.name}`}
              className="w-full resize-none rounded-lg border bg-card p-2.5 text-sm shadow-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitCard();
                }
                if (e.key === "Escape") {
                  setDraft("");
                  setAdding(false);
                }
              }}
            />
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={submitCard}>
                Add card
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft("");
                  setAdding(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 w-full justify-start text-muted-foreground"
            onClick={() => setAdding(true)}
          >
            <Plus />
            Add a card
          </Button>
        )}
      </div>
    </section>
  );
}

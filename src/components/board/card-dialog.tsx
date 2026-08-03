"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import type { Card } from "@/lib/db/schema";
import type { OrgMember } from "@/lib/services/members";
import { initialsOf } from "@/lib/initials";
import { toDateInputValue } from "@/lib/due-date";
import { updateCard, type CardPatch } from "@/app/(app)/board/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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

const UNASSIGNED = "unassigned";

export function CardDialog({
  card,
  listName,
  members,
  onClose,
  onDelete,
}: {
  card: Card | null;
  listName: string;
  members: OrgMember[];
  onClose: () => void;
  onDelete: (cardId: string) => void;
}) {
  const [title, setTitle] = useState(card?.title ?? "");
  const [description, setDescription] = useState(card?.description ?? "");
  const [due, setDue] = useState(toDateInputValue(card?.dueDate ?? null));
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // One dialog driven by id, so re-seed the fields whenever it opens on a
  // different card. Every field is controlled — an uncontrolled input whose
  // defaultValue changes underneath it silently keeps the old card's value.
  const [seededFrom, setSeededFrom] = useState(card);
  if (seededFrom !== card) {
    setSeededFrom(card);
    setTitle(card?.title ?? "");
    setDescription(card?.description ?? "");
    setDue(toDateInputValue(card?.dueDate ?? null));
  }

  if (!card) return null;

  async function save(patch: CardPatch, onFail?: () => void) {
    const result = await updateCard(card!.id, patch);
    if (!result.ok) {
      toast.error(result.error);
      onFail?.();
    }
  }

  function saveTitle() {
    const trimmed = title.trim();
    if (!trimmed) {
      // An empty title is rejected and the previous one kept.
      setTitle(card!.title);
      toast.error("A card needs a title.");
      return;
    }
    if (trimmed === card!.title) return;
    void save({ title: trimmed });
  }

  function saveDescription() {
    const trimmed = description.trim();
    if (trimmed === (card!.description ?? "")) return;
    void save({ description: trimmed });
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="sr-only">Card details</DialogTitle>
            <DialogDescription className="sr-only">
              Edit this card&apos;s title, description, assignee and due date.
            </DialogDescription>
            <Input
              value={title}
              aria-label="Card title"
              // Right padding keeps the text clear of the dialog's close button.
              className="h-9 pr-9 text-base font-medium"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
                if (e.key === "Escape") setTitle(card.title);
              }}
            />
            <p className="text-xs text-muted-foreground">in {listName}</p>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="card-description">Description</Label>
              <Textarea
                id="card-description"
                rows={4}
                placeholder="Add more detail…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={saveDescription}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="card-assignee">Assignee</Label>
                <Select
                  value={card.assigneeId ?? UNASSIGNED}
                  onValueChange={(value) =>
                    void save({
                      assigneeId: value === UNASSIGNED ? null : String(value),
                    })
                  }
                >
                  <SelectTrigger id="card-assignee" className="w-full">
                    <SelectValue>
                      {(value: string) => {
                        const found = members.find((m) => m.userId === value);
                        return found ? found.name : "Unassigned";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="card-due">Due date</Label>
                {/* Native, not a calendar component: the browser already does
                    this well and it is better on a phone. */}
                <Input
                  id="card-due"
                  type="date"
                  value={due}
                  onChange={(e) => {
                    setDue(e.target.value);
                    void save({ dueDate: e.target.value || null });
                  }}
                />
              </div>
            </div>

            {card.assigneeId && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Avatar className="size-6">
                  <AvatarImage
                    src={members.find((m) => m.userId === card.assigneeId)?.image ?? undefined}
                  />
                  <AvatarFallback className="text-[0.6rem]">
                    {initialsOf(
                      members.find((m) => m.userId === card.assigneeId)?.name ?? "?",
                    )}
                  </AvatarFallback>
                </Avatar>
                Assigned to{" "}
                {members.find((m) => m.userId === card.assigneeId)?.name ?? "someone"}
              </div>
            )}
          </div>

          {/* DialogContent already renders its own close button. */}
          <DialogFooter className="sm:justify-start">
            <Button variant="destructive" onClick={() => setConfirmingDelete(true)}>
              <Trash2 />
              Delete card
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{card.title}”?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep card</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmingDelete(false);
                onDelete(card.id);
                onClose();
              }}
            >
              Delete card
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlignLeft, MoreHorizontal, Trash2 } from "lucide-react";
import type { Card } from "@/lib/db/schema";
import type { OrgMember } from "@/lib/services/members";
import { cn } from "@/lib/utils";
import { initialsOf } from "@/lib/initials";
import { dueTone, formatDueDate, type DueTone } from "@/lib/due-date";
import { useHydrated } from "@/lib/use-hydrated";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const DUE_STYLES = {
  overdue: "border-destructive/30 bg-destructive/10 text-destructive",
  today: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  upcoming: "text-muted-foreground",
} as const;

export function CardFace({
  card,
  assignee,
  dragging,
  onDelete,
  onOpen,
}: {
  card: Card;
  assignee?: OrgMember;
  dragging?: boolean;
  onDelete?: () => void;
  onOpen?: () => void;
}) {
  // "Is this overdue?" depends on the clock and the timezone, which differ
  // between the server render and the browser. Stay neutral until hydrated, so
  // both renders agree, then colour it in from the viewer's own clock.
  const hydrated = useHydrated();
  const tone: DueTone = hydrated && card.dueDate ? dueTone(card.dueDate) : "upcoming";

  // A plain card stays plain: nothing renders unless it has been set.
  const hasMeta = Boolean(card.description || card.dueDate || assignee);

  return (
    <div
      className={cn(
        "group/card relative rounded-lg border bg-card p-2.5 text-sm shadow-xs",
        dragging && "shadow-md",
        onOpen && "cursor-pointer hover:border-ring/40",
      )}
      onClick={onOpen}
    >
      <p className="pr-6 leading-snug break-words">{card.title}</p>

      {hasMeta && (
        <div className="mt-2 flex items-center gap-2">
          {card.description && (
            <AlignLeft
              className="size-3.5 text-muted-foreground"
              aria-label="Has a description"
            />
          )}
          {card.dueDate && (
            <Badge variant="outline" className={cn("px-1.5 py-0", DUE_STYLES[tone])}>
              {formatDueDate(card.dueDate)}
            </Badge>
          )}
          {assignee && (
            <Avatar className="ml-auto size-5" title={assignee.name}>
              <AvatarImage src={assignee.image ?? undefined} alt="" />
              <AvatarFallback className="text-[0.55rem]">
                {initialsOf(assignee.name)}
              </AvatarFallback>
            </Avatar>
          )}
        </div>
      )}

      {onDelete && (
        <div className="absolute top-1 right-1 opacity-0 transition-opacity group-hover/card:opacity-100 focus-within:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Actions for ${card.title}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onDelete}>
                <Trash2 className="size-4" />
                Delete card
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}

export function CardTile({
  card,
  assignee,
  onDelete,
  onOpen,
}: {
  card: Card;
  assignee?: OrgMember;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      // The original is dimmed while its DragOverlay copy follows the cursor.
      className={cn("touch-none", isDragging && "opacity-40")}
      {...attributes}
      {...listeners}
    >
      <CardFace card={card} assignee={assignee} onDelete={onDelete} onOpen={onOpen} />
    </li>
  );
}

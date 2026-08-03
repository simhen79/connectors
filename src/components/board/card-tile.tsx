"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal, Trash2 } from "lucide-react";
import type { Card } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function CardFace({
  card,
  dragging,
  onDelete,
}: {
  card: Card;
  dragging?: boolean;
  onDelete?: () => void;
}) {
  return (
    <div
      className={cn(
        "group/card relative rounded-lg border bg-card p-2.5 text-sm shadow-xs",
        dragging && "shadow-md",
      )}
    >
      <p className="pr-6 leading-snug break-words">{card.title}</p>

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

export function CardTile({ card, onDelete }: { card: Card; onDelete: () => void }) {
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
      <CardFace card={card} onDelete={onDelete} />
    </li>
  );
}

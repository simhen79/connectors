"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { OrgMember } from "@/lib/services/members";
import type { Role } from "@/lib/authz";
import { initialsOf } from "@/lib/initials";
import { changeMemberRole, removeMember } from "@/app/(app)/members/actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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

const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// Fixed format rather than toLocaleDateString — the server's locale and the
// browser's disagree, and the mismatch fails hydration.
function formatJoined(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function MembersTable({
  members,
  currentUserId,
  currentRole,
  canManage,
  orgName,
}: {
  members: OrgMember[];
  currentUserId: string;
  currentRole: Role;
  canManage: boolean;
  orgName?: string;
}) {
  const [pendingRemove, setPendingRemove] = useState<OrgMember | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function onRoleChange(target: OrgMember, role: Role) {
    setBusy(target.memberId);
    const result = await changeMemberRole(target.memberId, role);
    setBusy(null);

    if (!result.ok) toast.error(result.error);
    else toast.success(`${target.name} is now ${ROLE_LABELS[role].toLowerCase()}.`);
  }

  async function onConfirmRemove() {
    const target = pendingRemove;
    setPendingRemove(null);
    if (!target) return;

    setBusy(target.memberId);
    const result = await removeMember(target.memberId);
    setBusy(null);

    if (!result.ok) toast.error(result.error);
    else toast.success(`${target.name} was removed.`);
  }

  /** An admin may not grant owner, so the option isn't offered either. */
  function rolesFor(target: OrgMember): Role[] {
    const base: Role[] = currentRole === "owner" ? ["owner", "admin", "member"] : ["admin", "member"];
    return base.includes(target.role) ? base : [target.role, ...base];
  }

  function canActOn(target: OrgMember): boolean {
    if (!canManage) return false;
    if (target.userId === currentUserId) return false;
    if (target.role === "owner" && currentRole !== "owner") return false;
    return true;
  }

  return (
    <>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Joined</TableHead>
              {canManage && <TableHead className="w-0" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => (
              <TableRow key={m.memberId}>
                {/* Table cells are nowrap by default, which pushes the actions
                    off a 375px screen. Letting the name wrap keeps them on it. */}
                <TableCell className="whitespace-normal">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <Avatar className="size-7">
                      <AvatarImage src={m.image ?? undefined} alt="" />
                      <AvatarFallback className="text-[0.65rem]">
                        {initialsOf(m.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{m.name}</span>
                    {m.userId === currentUserId && (
                      <Badge variant="secondary" className="px-1.5 py-0">
                        You
                      </Badge>
                    )}
                  </div>
                  <span className="mt-0.5 block text-xs text-muted-foreground sm:hidden">
                    {m.email}
                  </span>
                </TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">
                  {m.email}
                </TableCell>
                <TableCell>
                  {canActOn(m) ? (
                    <Select
                      value={m.role}
                      disabled={busy === m.memberId}
                      onValueChange={(value) => void onRoleChange(m, String(value) as Role)}
                    >
                      <SelectTrigger size="sm" aria-label={`Role for ${m.name}`}>
                        <SelectValue>
                          {(value: Role) => ROLE_LABELS[value] ?? "Member"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {rolesFor(m).map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {ROLE_LABELS[m.role]}
                    </span>
                  )}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {formatJoined(m.joinedAt)}
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    {canActOn(m) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-2"
                        disabled={busy === m.memberId}
                        onClick={() => setPendingRemove(m)}
                      >
                        Remove
                      </Button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {members.length === 1 && (
        <p className="mt-4 text-sm text-muted-foreground">
          It&apos;s just you — invite someone with a link.
        </p>
      )}

      <AlertDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => !open && setPendingRemove(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {pendingRemove?.name}
              {orgName ? ` from ${orgName}` : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              They lose access immediately. Cards assigned to them stay on the board,
              unassigned.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirmRemove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

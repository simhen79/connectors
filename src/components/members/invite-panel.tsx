"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Link2 } from "lucide-react";
import type { Role } from "@/lib/authz";
import { generateInviteLink, revokeInviteLink } from "@/app/(app)/members/invite-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type LiveLink = { id: string; token: string; role: Role };

const ROLE_LABELS: Record<string, string> = { admin: "Admin", member: "Member" };

export function InvitePanel({
  initialLink,
  canInviteAdmins,
}: {
  initialLink: LiveLink | null;
  canInviteAdmins: boolean;
}) {
  const [role, setRole] = useState<Role>(initialLink?.role ?? "member");
  const [link, setLink] = useState<LiveLink | null>(initialLink);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  // Built from the browser's own origin, so there is no APP_URL env var to
  // drift out of sync between localhost and a deployment.
  useEffect(() => setOrigin(window.location.origin), []);

  const url = link && origin ? `${origin}/join/${link.token}` : "";

  async function onGenerate() {
    setBusy(true);
    const result = await generateInviteLink(role);
    setBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (result.data) {
      setLink(result.data);
      toast.success("Invite link ready.");
    }
  }

  async function onRevoke() {
    if (!link) return;
    setBusy(true);
    const result = await revokeInviteLink(link.id);
    setBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setLink(null);
    toast.success("Invite link revoked.");
  }

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy — select the link and copy it manually.");
    }
  }

  return (
    <section className="mb-6 rounded-xl border p-4">
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Link2 className="size-4" />
          Invite link
        </h2>
        <p className="text-sm text-muted-foreground">
          Anyone with the link can join. Share it, and revoke it when you&apos;re done.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-role">They join as</Label>
          <Select
            value={role}
            disabled={busy}
            onValueChange={(value) => setRole(String(value) as Role)}
          >
            <SelectTrigger id="invite-role" className="w-36">
              <SelectValue>{(v: string) => ROLE_LABELS[v] ?? "Member"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="member">Member</SelectItem>
              {/* Owner is deliberately absent — the action rejects it too. */}
              {canInviteAdmins && <SelectItem value="admin">Admin</SelectItem>}
            </SelectContent>
          </Select>
        </div>

        <Button onClick={onGenerate} disabled={busy}>
          {link ? "Generate a new link" : "Generate link"}
        </Button>
      </div>

      {link && (
        <div className="mt-4 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              readOnly
              value={url}
              aria-label="Invite link"
              className="min-w-0 flex-1 font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button variant="outline" onClick={onCopy} disabled={!url}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button variant="ghost" onClick={onRevoke} disabled={busy || !link.id}>
              Revoke
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Anyone with this link can join as {ROLE_LABELS[link.role]}. Expires in 7 days.
          </p>
        </div>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import { Check, Copy, Plug, Unplug } from "lucide-react";
import { toast } from "sonner";
import { disconnectClient } from "@/app/(app)/settings/connections/actions";
import type { Connection } from "@/lib/services/connections";
import { SCOPE_DESCRIPTIONS } from "@/lib/oauth-scopes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/** Rendered from a fixed locale so the server and the client agree. */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function ConnectionsPanel({
  connections,
  mcpUrl,
  stable,
}: {
  connections: Connection[];
  mcpUrl: string;
  /** False when BETTER_AUTH_URL is unset, which breaks connectors on a custom domain. */
  stable: boolean;
}) {
  const [pending, setPending] = useState<Connection | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    await navigator.clipboard.writeText(mcpUrl);
    setCopied(true);
    toast.success("Endpoint copied.");
    setTimeout(() => setCopied(false), 2000);
  }

  async function onConfirmDisconnect() {
    if (!pending) return;
    setBusy(true);

    const result = await disconnectClient(pending.consentId);

    setBusy(false);
    setPending(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${pending.name} disconnected.`);
  }

  return (
    <>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Your MCP endpoint</CardTitle>
          <CardDescription>
            Add this URL as a custom connector in Claude — or any other MCP client —
            and it will walk you through signing in and approving access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-md bg-muted px-3 py-2 font-mono text-sm">
              {mcpUrl}
            </code>
            <Button variant="outline" size="icon" aria-label="Copy endpoint" onClick={onCopy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            </Button>
          </div>

          {!stable && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              <code className="font-mono">BETTER_AUTH_URL</code> isn&apos;t set, so this
              deployment has no fixed address. A connector needs one: the URL a client
              connects to has to match the one tokens are issued for, exactly. Set it to
              your real domain before adding this anywhere.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Connected applications</CardTitle>
          <CardDescription>
            Each of these can act as you, limited to what you approved and to what
            your role allows in each organisation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {connections.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <Plug className="size-6 text-muted-foreground" />
              <p className="text-sm font-medium">Nothing connected yet</p>
              <p className="text-sm text-muted-foreground">
                Applications you authorize will appear here, and you can cut them off
                from this page.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {connections.map((connection) => (
                <li
                  key={connection.consentId}
                  className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {connection.uri ? (
                        <a
                          href={connection.uri}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="underline-offset-4 hover:underline"
                        >
                          {connection.name}
                        </a>
                      ) : (
                        connection.name
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Connected {formatDate(connection.connectedAt)}
                      {connection.activeSessions > 0
                        ? ` · ${connection.activeSessions} active session${connection.activeSessions === 1 ? "" : "s"}`
                        : " · no active session"}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {connection.scopes.map((scope) => (
                        <Badge
                          key={scope}
                          variant="secondary"
                          title={SCOPE_DESCRIPTIONS[scope] ?? scope}
                        >
                          {scope}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPending(connection)}
                    disabled={busy}
                  >
                    <Unplug className="size-4" />
                    Disconnect
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {pending?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It can no longer renew its access, and it will have to ask your
              permission again to reconnect. A credential it is already holding keeps
              working until it expires, within the hour.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it connected</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirmDisconnect}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

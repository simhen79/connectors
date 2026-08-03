"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { followOAuthRedirect } from "@/lib/oauth-redirect";
import { SCOPE_DESCRIPTIONS } from "@/lib/oauth-scopes";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function ConsentForm({
  clientName,
  clientUri,
  policyUri,
  tosUri,
  scopes,
  userEmail,
}: {
  clientName: string;
  clientUri: string | null;
  policyUri: string | null;
  tosUri: string | null;
  scopes: string[];
  userEmail: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"accept" | "deny" | null>(null);

  async function decide(accept: boolean) {
    setPending(accept ? "accept" : "deny");
    setError(null);

    // No scopes are named here on purpose: omitting `scope` grants exactly what
    // was originally requested. Sending a list would let this form widen the
    // grant beyond what the screen described.
    const { data, error } = await authClient.oauth2.consent({ accept });

    if (error) {
      setError(error.message ?? "Could not complete the authorization.");
      setPending(null);
      return;
    }

    // Both answers redirect — approval carries an authorization code back to
    // the application, refusal carries `access_denied`.
    if (!followOAuthRedirect(data)) {
      setError("The authorization finished but sent us nowhere. Try again.");
      setPending(null);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{clientName} wants access to Lanes</CardTitle>
          <CardDescription>
            Signed in as {userEmail}. Approving lets it act on your behalf, with
            exactly the permissions you have.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <ul className="flex flex-col gap-3">
            {scopes.map((scope) => (
              <li key={scope} className="flex gap-3 text-sm">
                <span aria-hidden className="mt-0.5 text-primary">
                  &#10003;
                </span>
                <span>
                  {SCOPE_DESCRIPTIONS[scope] ?? scope}
                  {SCOPE_DESCRIPTIONS[scope] && (
                    <span className="block text-xs text-muted-foreground">{scope}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2">
            <Button size="lg" disabled={pending !== null} onClick={() => decide(true)}>
              {pending === "accept" ? "Approving…" : `Allow ${clientName}`}
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={pending !== null}
              onClick={() => decide(false)}
            >
              {pending === "deny" ? "Cancelling…" : "Cancel"}
            </Button>
          </div>

          {(clientUri || policyUri || tosUri) && (
            <p className="text-xs text-muted-foreground">
              {clientName}:{" "}
              {[
                clientUri && { href: clientUri, label: "website" },
                policyUri && { href: policyUri, label: "privacy policy" },
                tosUri && { href: tosUri, label: "terms" },
              ]
                .filter((link): link is { href: string; label: string } => Boolean(link))
                .map((link, index, all) => (
                  <span key={link.href}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline underline-offset-4"
                    >
                      {link.label}
                    </a>
                    {index < all.length - 1 ? ", " : ""}
                  </span>
                ))}
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

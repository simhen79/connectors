"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOrganisation } from "./actions";

export function OnboardingForm({ isFirst }: { isFirst: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);

    // On success the action redirects, so nothing after this runs.
    const result = await createOrganisation(name);

    if (result && !result.ok) {
      setError(result.error);
      setPending(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            {isFirst ? "Create your organisation" : "Create another organisation"}
          </CardTitle>
          <CardDescription>
            {isFirst
              ? "An organisation is your team's board. You'll be its owner."
              : "It gets its own board, members and invite links."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="org-name">Organisation name</Label>
              <Input
                id="org-name"
                required
                autoFocus
                placeholder="Acme"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "Creating…" : "Create organisation"}
            </Button>
          </form>

          {!isFirst && (
            <p className="mt-4 text-sm text-muted-foreground">
              <Link
                href="/board"
                className="text-primary underline-offset-4 hover:underline"
              >
                Back to the board
              </Link>
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

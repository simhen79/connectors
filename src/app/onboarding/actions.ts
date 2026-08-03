"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { ActionResult } from "@/lib/actions";
import { seedStarterLists } from "@/lib/board";

/**
 * Better Auth rejects duplicate slugs. A short random suffix is cheaper than a
 * check-and-retry loop and invisible to the user, who never sees the slug.
 */
function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 8);
  return base ? `${base}-${suffix}` : `org-${suffix}`;
}

export async function createOrganisation(name: string): Promise<ActionResult> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Give your organisation a name." };

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect("/sign-in");

  let organizationId: string;
  try {
    // The creator becomes owner automatically.
    const org = await auth.api.createOrganization({
      body: { name: trimmed, slug: slugify(trimmed) },
      headers: requestHeaders,
    });
    if (!org) return { ok: false, error: "Could not create the organisation." };
    organizationId = org.id;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not create the organisation.",
    };
  }

  // A new org must never open on an empty board.
  await seedStarterLists(organizationId);

  await auth.api.setActiveOrganization({
    body: { organizationId },
    headers: requestHeaders,
  });

  redirect("/board");
}

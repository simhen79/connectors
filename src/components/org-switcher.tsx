"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Org = { id: string; name: string };

export function OrgSwitcher({
  activeOrgId,
  activeOrgName,
}: {
  activeOrgId: string;
  activeOrgName: string;
}) {
  const router = useRouter();
  const { data: organisations } = authClient.useListOrganizations();
  const [switching, setSwitching] = useState(false);

  const orgs: Org[] = organisations ?? [{ id: activeOrgId, name: activeOrgName }];

  async function switchTo(organizationId: string) {
    if (organizationId === activeOrgId) return;
    setSwitching(true);
    await authClient.organization.setActive({ organizationId });
    // Without the refresh the server components keep rendering the previous
    // org's data and it looks like switching is broken.
    router.refresh();
    setSwitching(false);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="sm" disabled={switching} className="gap-1.5">
            <span className="max-w-[10rem] truncate font-medium">{activeOrgName}</span>
            <ChevronsUpDown className="text-muted-foreground" />
          </Button>
        }
      />
      <DropdownMenuContent align="start" className="w-56">
        {orgs.map((org) => (
          <DropdownMenuItem key={org.id} onClick={() => switchTo(org.id)}>
            <span className="flex-1 truncate">{org.name}</span>
            {org.id === activeOrgId && <Check className="size-4" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/onboarding")}>
          <Plus className="size-4" />
          Create organisation
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

import { requireOrg } from "@/lib/authz";

// Feature 08 replaces this with the real members table.
export default async function MembersPage() {
  const { role } = await requireOrg();

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Members</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your role here is {role}.</p>
    </main>
  );
}

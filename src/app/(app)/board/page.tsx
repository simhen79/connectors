import { requireOrg } from "@/lib/authz";

// Feature 06 replaces this with the real board.
export default async function BoardPage() {
  const { user, role } = await requireOrg();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Board</h1>
      <p className="text-sm text-muted-foreground">
        Signed in as {user.email} — role: {role}
      </p>
    </main>
  );
}

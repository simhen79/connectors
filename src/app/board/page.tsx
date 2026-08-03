import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

// Placeholder. Feature 04 moves this into the (app) group behind requireOrg().
export default async function BoardPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Board</h1>
      <p className="text-sm text-muted-foreground">
        Signed in as {session.user.email}
      </p>
    </main>
  );
}

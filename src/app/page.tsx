import Link from "next/link";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { hasAuthSecret, hasDatabase } from "@/lib/env";
import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";

const CAPABILITIES = [
  {
    title: "Drag cards across the board",
    body: "Pick a card up, drop it where the work actually is. The order is saved as you go and it's still there when you come back.",
  },
  {
    title: "Invite your team with one link",
    body: "Generate a link, send it to whoever needs it. They sign up and land straight on your board. Revoke it when you're done.",
  },
  {
    title: "Owners, admins and members",
    body: "Everyone can work the board. Admins shape the columns and manage people. Owners keep control of the organisation.",
  },
];

// The header changes with the session, and the setup notice must never be baked
// into static HTML at build time — see the note in ./sign-in/page.tsx.
export const dynamic = "force-dynamic";

export default async function Home() {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  // A landing page that offers "Sign up" to someone already signed in looks
  // broken, so the header is decided server-side.
  const session =
    hasDatabase && hasAuthSecret
      ? await auth.api.getSession({ headers: await headers() })
      : null;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-6">
          <span className="font-semibold tracking-tight">Lanes</span>
          <nav className="flex items-center gap-2">
            {session ? (
              <Button size="sm" nativeButton={false} render={<Link href="/board" />}>
                Go to board
              </Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<Link href="/sign-in" />}
                >
                  Sign in
                </Button>
                <Button size="sm" nativeButton={false} render={<Link href="/sign-up" />}>
                  Get started
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto w-full max-w-5xl px-6 py-20 sm:py-28">
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            A shared Kanban board for your team.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground text-pretty">
            Create an organisation, invite people with a link, and move work across the
            board together.
          </p>
          <div className="mt-8">
            <Button
              size="lg"
              nativeButton={false}
              render={<Link href={session ? "/board" : "/sign-up"} />}
            >
              {session ? "Go to board" : "Get started"}
            </Button>
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-6 pb-24">
          <h2 className="text-sm font-medium text-muted-foreground">What you can do</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {CAPABILITIES.map((c) => (
              <div key={c.title} className="rounded-xl border p-5">
                <h3 className="font-medium">{c.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground text-pretty">{c.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-6 py-6 text-sm text-muted-foreground">
          <span>Lanes · {new Date().getFullYear()}</span>
          <nav className="flex items-center gap-4">
            {session ? (
              <Link href="/board" className="hover:text-foreground">
                Board
              </Link>
            ) : (
              <>
                <Link href="/sign-in" className="hover:text-foreground">
                  Sign in
                </Link>
                <Link href="/sign-up" className="hover:text-foreground">
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </footer>
    </div>
  );
}

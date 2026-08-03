import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SetupNoticeIfMisconfigured } from "@/components/setup-notice";

export default function Home() {
  const notice = SetupNoticeIfMisconfigured();
  if (notice) return notice;

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Lanes</h1>
      <Button size="lg" nativeButton={false} render={<Link href="/sign-up" />}>
        Get started
      </Button>
    </main>
  );
}

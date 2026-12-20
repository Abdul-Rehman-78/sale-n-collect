import { AppLink as Link } from "@/components/loading/app-link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Offline — Amekit Sales and Collect",
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--color-canvas)] px-6 text-center">
      <p className="text-lg font-semibold text-[var(--color-ink)]">You&apos;re offline</p>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        Amekit Sales and Collect needs a connection for sign-in, saving documents, and FBR fiscalization. Cached
        pages may still open; reconnect to continue working.
      </p>
      <Link href="/login" className={cn(buttonVariants(), "mt-6 inline-flex min-h-11 items-center")}>
        Back to sign in
      </Link>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useTransition } from "react";
import { AlertCircle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CollectionsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <div
      role="alert"
      dir="ltr"
      lang="en"
      className="erp-english-only-pane flex min-h-[calc(100dvh-10rem)] items-center justify-center max-md:min-h-[calc(100dvh-7rem)]"
    >
      <section className="w-full max-w-[420px] rounded-[28px] bg-[var(--color-danger-tint)] px-8 pb-9 pt-12 text-center shadow-[0_32px_64px_-32px_rgba(39,75,63,0.28)] max-md:px-6 max-md:pb-7 max-md:pt-10">
        <div
          aria-hidden
          className="mx-auto flex size-[72px] items-center justify-center rounded-full bg-card max-md:size-16"
        >
          <AlertCircle className="size-[30px] text-destructive max-md:size-7" strokeWidth={2} />
        </div>

        <h2 className="mt-6 text-2xl font-semibold tracking-tight text-foreground max-md:mt-5 max-md:text-[22px]">
          Collections unavailable
        </h2>
        <p className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground max-md:text-sm">
          We couldn’t load your balances. Please try again.
        </p>

        <Button
          type="button"
          disabled={isPending}
          onClick={() => startTransition(() => retry())}
          className="mt-8 h-12 w-full gap-2 rounded-full border-0 bg-[var(--color-forest)] text-[15px] font-medium text-[var(--color-on-forest)] hover:bg-[var(--color-forest)] hover:opacity-90 max-md:mt-7"
        >
          <RotateCw className={`size-[18px] ${isPending ? "animate-spin" : ""}`} aria-hidden />
          {isPending ? "Retrying…" : "Try again"}
        </Button>

        <Link
          href="/"
          className="mt-4 inline-block rounded-md py-2.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)]"
        >
          Go to dashboard
        </Link>

        {error.digest ? (
          <p className="mt-7 text-xs text-muted-foreground">
            Ref <span className="font-mono">{error.digest}</span>
          </p>
        ) : null}
      </section>
    </div>
  );
}

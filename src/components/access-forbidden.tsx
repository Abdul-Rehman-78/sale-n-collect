import { AppLink as Link } from "@/components/loading/app-link";
import { Lock } from "lucide-react";

export function AccessForbidden({ moduleLabel }: { moduleLabel?: string }) {
  return (
    <div className="flex min-h-[min(20rem,45vh)] flex-col items-center justify-center rounded-[var(--radius-card)] border border-border bg-card px-6 py-10 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
        <Lock className="size-6 text-muted-foreground" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold text-foreground">Access restricted</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        {moduleLabel
          ? `You do not have permission to open ${moduleLabel}.`
          : "You do not have permission to open this page."}{" "}
        Ask your company admin to enable the module or update your staff permissions.
      </p>
      <Link
        href="/settings/profile"
        className="mt-6 text-sm font-medium text-[var(--color-violet-deep)] underline-offset-2 hover:underline"
      >
        Profile settings
      </Link>
    </div>
  );
}

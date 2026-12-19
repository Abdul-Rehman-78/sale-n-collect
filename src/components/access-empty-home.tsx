import { AppLink as Link } from "@/components/loading/app-link";
import { ShieldOff } from "lucide-react";

export function AccessEmptyHome() {
  return (
    <div className="flex min-h-[min(24rem,50vh)] flex-col items-center justify-center rounded-[var(--radius-card)] border border-border bg-card px-6 py-12 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
        <ShieldOff className="size-6 text-muted-foreground" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold text-foreground">No modules enabled</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Your company administrator has not turned on any ERP modules for your account yet. You can still
        update your profile and sign out from the sidebar.
      </p>
      <Link
        href="/settings/profile"
        className="mt-6 text-sm font-medium text-[var(--color-violet-deep)] underline-offset-2 hover:underline"
      >
        Open profile settings
      </Link>
    </div>
  );
}

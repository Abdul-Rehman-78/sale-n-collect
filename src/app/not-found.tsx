import { AppLink as Link } from "@/components/loading/app-link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-muted-on-field)]">Amekit Sales and Collect</p>
      <h1 className="text-2xl font-semibold text-[var(--color-ink)]">Page not found</h1>
      <p className="text-sm text-[var(--color-muted-on-field)]">
        The page you are looking for does not exist or may have been moved.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button nativeButton={false} render={<Link href="/" />}>
          Back to ERP
        </Button>
        <Button nativeButton={false} variant="outline" render={<Link href="/login" />}>
          Sign in
        </Button>
      </div>
    </div>
  );
}

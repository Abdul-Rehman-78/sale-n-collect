import { AppLink as Link } from "@/components/loading/app-link";
import { Button } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Access denied</h1>
      <p className="text-sm text-[var(--color-muted-on-field)]">
        Your account cannot open this area. Platform console routes are reserved for the superadmin.
      </p>
      <Button nativeButton={false} render={<Link href="/" />}>Back to ERP</Button>
    </div>
  );
}

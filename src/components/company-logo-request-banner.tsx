import Link from "next/link";
import { ImagePlus } from "lucide-react";

/** Shown to company admins and staff when the platform has asked for a company logo and none is uploaded. */
export function CompanyLogoRequestBanner() {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-4 py-3">
      <div className="flex items-center gap-3">
        <ImagePlus className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <p className="text-sm text-foreground">
          Amekit Sales and Collect has asked you to upload your company logo. It appears on your invoices and in the sidebar.
        </p>
      </div>
      <Link
        href="/maintain/print-formats"
        className="inline-flex min-h-10 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
      >
        Upload logo
      </Link>
    </div>
  );
}

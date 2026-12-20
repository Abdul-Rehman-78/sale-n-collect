import { AppLink as Link } from "@/components/loading/app-link";
import { cn } from "@/lib/utils";

type PublicFooterTone = "default" | "on-forest" | "on-canvas";

const toneStyles: Record<
  PublicFooterTone,
  { footer: string; link: string; separator: string; copyright: string }
> = {
  default: {
    footer: "border-t border-[var(--color-border-subtle)] text-[var(--color-muted-on-field)]",
    link: "hover:text-[var(--color-ink)] hover:underline",
    separator: "text-[var(--color-muted-on-field)]",
    copyright: "text-[var(--color-muted-on-field)]",
  },
  "on-forest": {
    footer: "border-t border-white/15 text-white/90",
    link: "text-[var(--color-lime)] hover:text-white hover:underline",
    separator: "text-white/50",
    copyright: "text-white/75",
  },
  "on-canvas": {
    footer: "border-t border-[var(--color-border-subtle)] text-[var(--color-forest)]",
    link: "text-[var(--color-forest)] hover:text-[var(--color-lime)] hover:underline",
    separator: "text-[var(--color-forest)]/45",
    copyright: "text-[var(--color-forest)]/75",
  },
};

export function PublicFooter({
  tone = "default",
  className,
  legalOnly = false,
  compact = false,
}: {
  tone?: PublicFooterTone;
  className?: string;
  legalOnly?: boolean;
  /** Tighter auth mobile footer: links row + copyright, no dot separators. */
  compact?: boolean;
}) {
  const styles = toneStyles[tone];

  return (
    <footer
      className={cn(
        "px-6 py-6 text-center text-sm",
        styles.footer,
        compact && "auth-footer-compact",
        className
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-center justify-center gap-x-4 gap-y-2",
          compact && "auth-footer-compact-links"
        )}
      >
        <Link href="/privacy" className={styles.link}>
          Privacy
        </Link>
        {!compact ? <span aria-hidden className={styles.separator}>·</span> : null}
        <Link href="/terms" className={styles.link}>
          {compact ? "Terms" : "Terms & Conditions"}
        </Link>
        {!legalOnly ? (
          <>
            <span aria-hidden className={styles.separator}>·</span>
            <Link href="/login" className={styles.link}>Sign in</Link>
            <span aria-hidden className={styles.separator}>·</span>
            <Link href="/signup" className={styles.link}>Sign up</Link>
          </>
        ) : null}
      </div>
      <p className={cn("mt-3", styles.copyright)}>© {new Date().getFullYear()} Amekit Sales and Collect</p>
    </footer>
  );
}

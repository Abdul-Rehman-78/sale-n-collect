import { Mail } from "lucide-react";

import { cn } from "@/lib/utils";
import { providerLogoFor, type EmailProviderKey } from "./email-provider-logo";

export type { EmailProviderKey } from "./email-provider-logo";

export type EmailProviderTileProps = {
  provider: EmailProviderKey;
  /** Mailbox host, used to pick a vendor logo for smtp, imap and custom tiles. */
  host?: string | null;
  /** Accessible name. Used only when the tile is not decorative. */
  label?: string;
  /** Decorative tiles sit beside text that already names the provider and are hidden from assistive tech. */
  decorative?: boolean;
  className?: string;
};

/** 40px rounded tile showing the provider logo (salesflow's public SVGs) or a monogram fallback. */
export function EmailProviderTile({
  provider,
  host,
  label,
  decorative = true,
  className,
}: EmailProviderTileProps) {
  const logo = providerLogoFor(provider, host);
  const sharedProps = {
    role: decorative ? undefined : ("img" as const),
    "aria-label": decorative ? undefined : label,
    "aria-hidden": decorative ? true : undefined,
  };

  if (logo.kind === "icon") {
    return (
      <span
        {...sharedProps}
        className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full", logo.surface, className)}
      >
        <Mail className="size-5" aria-hidden />
      </span>
    );
  }

  if (logo.kind === "monogram") {
    return (
      <span
        {...sharedProps}
        className={cn(
          "inline-flex size-10 shrink-0 select-none items-center justify-center rounded-xl text-sm font-semibold tracking-tight",
          logo.surface,
          className
        )}
      >
        {logo.text}
      </span>
    );
  }

  if (logo.framed) {
    return (
      <span
        {...sharedProps}
        className={cn(
          "inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--color-ink-solid)]",
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- static public SVG */}
        <img src={logo.src} alt={logo.alt} width={40} height={40} className="size-full scale-[1.18] object-contain" />
      </span>
    );
  }

  return (
    <span
      {...sharedProps}
      className={cn("inline-flex size-10 shrink-0 items-center justify-center", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static public SVG */}
      <img src={logo.src} alt={logo.alt} width={40} height={40} className="size-full object-contain" />
    </span>
  );
}

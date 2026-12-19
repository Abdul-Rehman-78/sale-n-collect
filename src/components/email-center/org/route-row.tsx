"use client";

import type { ReactNode } from "react";

import { EmailProviderTile, EmailStatusBadge, EmailSwitch, type EmailProviderKey, type EmailStatusTone } from "@/components/email-center/ui";
import { cn } from "@/lib/utils";

import { Pill } from "./org-primitives";
import { RouteDiagnostics, type RouteDiagnosticsProps } from "./diagnostic-panel";

export type RouteRowSwitch = {
  checked: boolean;
  disabled: boolean;
  /** Accessible name, already translated. */
  ariaLabel: string;
  onCheckedChange: (checked: boolean) => void;
  /** True while this switch's change is saving: shows a spinner and blocks clicks. */
  pending?: boolean;
};

export type RouteRowProps = {
  provider: EmailProviderKey;
  title: string;
  tone: EmailStatusTone;
  /** Null hides the status badge. */
  statusLabel: string | null;
  /** Pill shown beside the title, for example "Active". */
  activeLabel?: string | null;
  /** address · date. Empty when unknown. */
  subline: string;
  /** Visible reason, for example why the switch is disabled. */
  reason?: string | null;
  /** Visible error text (failure copy). */
  error?: string | null;
  /** Action buttons, placed bottom left. */
  actions?: ReactNode;
  switchControl?: RouteRowSwitch;
  highlighted?: boolean;
  /** Extra text shown above the actions, for example the managed route note. */
  note?: ReactNode;
  /**
   * Standalone Diagnostics disclosure, under the row. Omit when the caller has no stage data.
   * Shown only when the route has stages or a failure code. Repair is passed through only if the caller sets onRepair.
   */
  diagnostics?: RouteDiagnosticsProps;
  /** Extra content under the actions row, for example an expanded diagnostics panel. */
  footer?: ReactNode;
  /** One-line row (name, badges, switch on the right). Shows the subline under the name; ignores the bottom switch row. */
  compact?: boolean;
  className?: string;
};

/**
 * One route in the Sending or Receiving list: provider tile, name, status badge,
 * subline, actions and the on/off switch bottom right. min-w-0 everywhere so long
 * addresses wrap or truncate inside the card at 375px.
 */
export function RouteRow({
  provider,
  title,
  tone,
  statusLabel,
  activeLabel,
  subline,
  reason,
  error,
  actions,
  switchControl,
  highlighted = false,
  note,
  diagnostics,
  footer,
  compact = false,
  className,
}: RouteRowProps) {
  const statusBadge = statusLabel ? (
    tone === "ready" ? <Pill tone="active">{statusLabel}</Pill> : <EmailStatusBadge tone={tone} label={statusLabel} />
  ) : null;
  const switchEl = switchControl ? (
    <EmailSwitch
      checked={switchControl.checked}
      disabled={switchControl.disabled}
      pending={switchControl.pending}
      aria-label={switchControl.ariaLabel}
      onCheckedChange={switchControl.onCheckedChange}
      className="ms-auto"
    />
  ) : null;

  return (
    <article
      aria-label={title}
      className={cn(
        "flex min-w-0 flex-col rounded-xl border",
        compact ? "gap-2.5 p-3" : "gap-2 p-3 md:p-3.5",
        highlighted ? "border-[var(--color-forest)]" : "border-[var(--color-border-subtle)]",
        className,
      )}
    >
      {compact ? (
        <div className="flex min-w-0 items-center gap-3">
          <EmailProviderTile provider={provider} decorative />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 max-w-full truncate text-sm font-semibold" title={title}>
                {title}
              </h3>
              {activeLabel ? <Pill tone="active">{activeLabel}</Pill> : null}
              {statusBadge}
            </div>
            {subline ? <p className="mt-0.5 min-w-0 text-xs break-words text-muted-foreground [overflow-wrap:anywhere]">{subline}</p> : null}
          </div>
          {switchEl}
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-3">
          <EmailProviderTile provider={provider} decorative />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 max-w-full truncate text-sm font-semibold" title={title}>
                {title}
              </h3>
              {activeLabel ? <Pill tone="active">{activeLabel}</Pill> : null}
              {statusBadge}
            </div>
            {subline ? <p className="mt-0.5 min-w-0 text-xs break-words text-muted-foreground [overflow-wrap:anywhere]">{subline}</p> : null}
          </div>
          {switchEl}
        </div>
      )}
      {note}
      {error ? <p className="min-w-0 text-xs break-words text-destructive">{error}</p> : null}
      {reason ? <p className="min-w-0 text-xs break-words text-muted-foreground">{reason}</p> : null}
      {diagnostics ? (
        <RouteDiagnostics {...diagnostics} actions={actions} />
      ) : actions ? (
        <div className="-ms-2 flex min-w-0 flex-wrap items-center gap-0.5">{actions}</div>
      ) : null}
      {footer}
    </article>
  );
}

/** The list of channels that can still be added. No heading: the rows name themselves. */
export function AddChannelBlock({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-2">{children}</div>;
}

/** One row inside an "Add another ... channel" block. The action sits under the copy on phones. */
export function AddChannelItem({
  provider,
  host,
  title,
  description,
  action,
}: {
  provider: EmailProviderKey;
  /** Mailbox host, picks the vendor logo for mailbox presets. */
  host?: string | null;
  title: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <div className="@container min-w-0 rounded-xl bg-[var(--color-field)] p-3">
      <div className="flex min-w-0 flex-col gap-3 @[16rem]:flex-row @[16rem]:items-center @[16rem]:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <EmailProviderTile provider={provider} host={host} decorative />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-medium break-words">{title}</p>
            <p className="line-clamp-2 text-xs break-words text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="shrink-0">{action}</div>
      </div>
    </div>
  );
}

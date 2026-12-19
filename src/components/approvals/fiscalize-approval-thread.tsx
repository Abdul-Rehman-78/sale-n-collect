"use client";

import { DicebearAvatar } from "@/components/dicebear-avatar";
import type { ApprovalThreadEvent, ApprovalThreadKind } from "@/lib/fiscalize-thread";
import { timeAgo } from "@/lib/fiscalize-time";
import { cn } from "@/lib/utils";

const VERB: Record<ApprovalThreadKind, string> = {
  requested: "requested approval",
  resubmitted: "resubmitted after editing",
  approved: "approved",
  rejected: "marked not approved",
  withdrawn: "withdrew the request",
};

type RoundGroup = { round: number; at: string; events: ApprovalThreadEvent[] };

function groupByRound(events: ApprovalThreadEvent[]): RoundGroup[] {
  const groups: RoundGroup[] = [];
  for (const event of events) {
    const last = groups[groups.length - 1];
    if (last && last.round === event.round) {
      last.events.push(event);
    } else {
      groups.push({ round: event.round, at: event.at, events: [event] });
    }
  }
  return groups;
}

function ThreadMessage({ event }: { event: ApprovalThreadEvent }) {
  const isDecision = event.kind === "approved" || event.kind === "rejected";
  const bubbleTone = cn(
    "rounded-2xl px-4 py-3 text-sm leading-relaxed",
    event.kind === "rejected" && "rounded-tr-md bg-red-50 font-medium text-red-700 dark:bg-red-950/30 dark:text-red-300",
    event.kind === "approved" && "rounded-tr-md bg-[var(--color-success-ink)]/10 font-medium text-[var(--color-success-ink)]",
    !isDecision && "rounded-tl-md bg-[var(--color-field)] text-[var(--color-ink)]",
  );

  return (
    <div className={cn("flex items-end gap-3", isDecision && "flex-row-reverse")}>
      <DicebearAvatar
        userId={event.actorId ?? "unknown"}
        avatarStyle={event.actorAvatarStyle}
        size={36}
        fallbackInitial={event.actorName}
        alt=""
      />
      <div className={cn("flex min-w-0 max-w-[85%] flex-col gap-1.5", isDecision && "items-end")}>
        <div className={cn("flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground", isDecision && "justify-end")}>
          <span className="font-medium text-[var(--color-ink)]">{event.actorName}</span>
          {isDecision || event.kind === "resubmitted" ? (
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                event.kind === "approved" && "bg-[var(--color-success-ink)]/10 text-[var(--color-success-ink)]",
                event.kind === "rejected" && "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400",
                event.kind === "resubmitted" && "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
              )}
            >
              {event.kind === "approved" ? "Approved" : event.kind === "resubmitted" ? "Resubmitted" : "Not approved"}
            </span>
          ) : (
            <span>{VERB[event.kind]}</span>
          )}
          <span aria-hidden>·</span>
          <time dateTime={event.at}>{timeAgo(event.at)}</time>
        </div>
        {event.note ? <div className={bubbleTone}>{event.note}</div> : null}
      </div>
    </div>
  );
}

/** The request and its replies, grouped by round. Each message carries the sender's avatar. */
export function FiscalizeApprovalThread({ events }: { events: ApprovalThreadEvent[] }) {
  if (!events.length) {
    return <p className="text-sm text-muted-foreground">No messages yet.</p>;
  }

  return (
    <ol className="flex flex-col gap-6" aria-label="Approval messages">
      {groupByRound(events).map((group) => (
        <li key={group.round} className="flex flex-col gap-4">
          <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Round {group.round}</span>
            <span className="h-px flex-1 bg-[var(--color-border-subtle)]" aria-hidden />
            <span className="font-normal normal-case tracking-normal">{timeAgo(group.at)}</span>
          </div>
          <div className="flex flex-col gap-4">
            {group.events.map((event) => (
              <ThreadMessage key={event.id} event={event} />
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

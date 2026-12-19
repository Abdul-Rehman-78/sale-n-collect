import { Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EmailDailyUsage, EmailLaneUsage } from "@/lib/collections/email-billing/types";

function laneText(lane: EmailLaneUsage) {
  return lane.unlimited || lane.limit === null ? `${lane.used.toLocaleString("en-PK")} sent` : `${lane.used.toLocaleString("en-PK")}/${lane.limit.toLocaleString("en-PK")}`;
}

/**
 * Today's company email allowance, read from the email control center. Merged orgs show the one
 * shared pool; split orgs show the manual lane, the lane that user-clicked sends count against.
 */
export function EmailAllowanceCounter({ usage, className }: { usage: EmailDailyUsage | null; className?: string }) {
  const pooled = usage?.available ? usage.pooled : null;
  const shown = pooled ?? usage?.manual ?? null;
  const limited = shown !== null && !shown.unlimited && shown.limit !== null;
  const used = shown?.used ?? 0;
  const limit = limited ? shown.limit! : 0;
  const full = limited && used >= limit;
  const near = limited && !full && used >= limit * 0.9;
  const reset = usage?.resetsAt ? new Date(usage.resetsAt).toLocaleTimeString("en-PK", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }) : "";
  const modeNote = usage?.mode === "observe" ? "Limits are recorded but not enforced yet." : usage?.mode === "off" ? "Limits are not enforced." : "";
  const title = usage?.available
    ? pooled
      ? `Shared pool ${laneText(pooled)} sends today, across manual and automation. Resets${reset ? ` at ${reset}` : ""} (Asia/Karachi). ${modeNote}`.trim()
      : `Manual sends ${laneText(usage.manual)} · automation ${laneText(usage.automation)}. Resets${reset ? ` at ${reset}` : ""} (Asia/Karachi). ${modeNote}`.trim()
    : "Email allowance is unavailable right now.";
  return <div role="status" aria-label={usage?.available ? `${laneText(shown!)} ${pooled ? "email sends" : "manual emails"} today` : "Email allowance unavailable"} title={title}
    className={cn("flex h-11 shrink-0 items-center gap-3 self-end rounded-2xl bg-card px-4 md:self-auto", className)}>
    <Mail className={cn("size-4 shrink-0", full ? "text-destructive" : "text-muted-foreground")} aria-hidden />
    <div className="min-w-0">
      <p className={cn("text-sm font-medium leading-none tabular-nums", full && "text-destructive", near && "text-[var(--color-warning-ink)]")}>
        {!usage ? "–" : !usage.available ? "Unavailable" : limited ? <>{used.toLocaleString("en-PK")}<span className="text-muted-foreground">/{limit.toLocaleString("en-PK")}</span></> : used.toLocaleString("en-PK")}
        {usage?.available ? <span className="text-xs font-normal text-muted-foreground md:max-xl:hidden">{pooled ? " sends today" : " manual today"}</span> : null}
      </p>
    </div>
    {limited ? <svg viewBox="0 0 32 32" className="size-8 shrink-0 -rotate-90 md:size-6" aria-hidden>
      <circle cx="16" cy="16" r="12.5" fill="none" strokeWidth="3.5" className="stroke-muted" />
      <circle cx="16" cy="16" r="12.5" fill="none" strokeWidth="3.5" strokeLinecap="round" pathLength={100}
        strokeDasharray={`${Math.min(100, (used / limit) * 100)} 100`}
        className={cn("transition-[stroke-dasharray] duration-300 motion-reduce:transition-none", full ? "stroke-destructive" : near ? "stroke-[var(--color-warning-ink)]" : "stroke-[var(--color-forest)]")} />
    </svg> : null}
  </div>;
}

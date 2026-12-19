"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Header refresh button shared by the WhatsApp and Email inboxes. Progress shows only as a spinner on the
 * button; the caller keeps the current list on screen and updates it in place.
 */
export function InboxRefreshButton({
  label,
  refreshing,
  onRefresh,
  disabled = false,
}: {
  label: string;
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
  /** Extra reasons to disable the button (e.g. offline). It is always disabled while refreshing. */
  disabled?: boolean;
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      className="!size-10 !rounded-xl"
      aria-label={label}
      title={label}
      aria-busy={refreshing}
      disabled={refreshing || disabled}
      onClick={() => void onRefresh()}
    >
      <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
    </Button>
  );
}

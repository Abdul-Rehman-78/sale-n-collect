"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

async function copyAcceptUrl(acceptUrl: string) {
  try {
    await navigator.clipboard.writeText(acceptUrl);
    toast.success("Invitation link copied");
  } catch {
    toast.error("Could not copy the link. Please try again.");
  }
}

export function CopyInvitationLinkButton({
  acceptUrl,
  disabled,
}: {
  acceptUrl: string;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      onClick={() => copyAcceptUrl(acceptUrl)}
      className="min-h-10 transition-transform active:scale-[0.96]"
    >
      Copy invitation link
    </Button>
  );
}

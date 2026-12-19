"use client";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ImportConfirmationDialog({ kind, onCancel, onConfirm }: {
  kind: "leave" | "reset" | null; onCancel: () => void; onConfirm: () => void;
}) {
  const reset = kind === "reset";
  return <ConfirmDialog
    open={Boolean(kind)}
    onOpenChange={(open) => { if (!open) onCancel(); }}
    title={reset ? "Reset this review?" : "Leave this review?"}
    description={reset ? "Your edits will be replaced with the latest extraction from the source file." : "Your unsaved changes will be discarded. Previously saved progress will still be available."}
    cancelLabel="Keep reviewing"
    confirmLabel={reset ? "Reset review" : "Discard changes"}
    confirmVariant="destructive"
    onConfirm={onConfirm}
  />;
}

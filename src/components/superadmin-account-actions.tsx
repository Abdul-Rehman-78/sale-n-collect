"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { setPlatformUserActive } from "@/actions/platform";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function SuperadminAccountActions({
  tenantId,
  userId,
  active,
  isSelf,
  isSuperadminRole,
}: {
  tenantId: string;
  userId: string;
  active: boolean;
  isSelf: boolean;
  isSuperadminRole: boolean;
}) {
  const [confirmNext, setConfirmNext] = useState<boolean | null>(null);
  const [applying, setApplying] = useState(false);
  const confirmLock = useRef(false);

  function run(nextActive: boolean) {
    if (confirmLock.current) return;
    setConfirmNext(nextActive);
  }

  async function applyActive() {
    if (confirmNext === null || confirmLock.current) return;
    const nextActive = confirmNext;
    confirmLock.current = true;
    setApplying(true);
    try {
      const result = await setPlatformUserActive(tenantId, userId, nextActive);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(nextActive ? "Account reactivated" : "Account deactivated");
    } finally {
      confirmLock.current = false;
      setApplying(false);
    }
  }

  const dialog = (
    <ConfirmDialog
      open={confirmNext !== null}
      onOpenChange={(open) => { if (!open && !confirmLock.current) setConfirmNext(null); }}
      title={confirmNext ? "Reactivate this account?" : "Deactivate this account?"}
      description={confirmNext
        ? "This user will be able to sign in again."
        : "This user will not be able to sign in. Company data is kept."}
      confirmLabel={applying ? "Updating…" : confirmNext ? "Reactivate" : "Deactivate"}
      confirmVariant={confirmNext ? "default" : "destructive"}
      pending={applying}
      onConfirm={applyActive}
    />
  );

  if (isSelf) {
    return <span className="text-xs text-muted-foreground">You</span>;
  }

  if (isSuperadminRole && active) {
    return <span className="text-xs text-muted-foreground">Protected</span>;
  }

  if (active) {
    return (
      <>
        <Button type="button" variant="outline" size="sm" disabled={applying} onClick={() => run(false)}>
          {applying ? "…" : "Deactivate"}
        </Button>
        {dialog}
      </>
    );
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={applying} onClick={() => run(true)}>
        {applying ? "…" : "Reactivate"}
      </Button>
      {dialog}
    </>
  );
}

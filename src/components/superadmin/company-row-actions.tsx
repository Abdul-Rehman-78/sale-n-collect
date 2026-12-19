"use client";

import { useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowRight, Ban, LogIn, Power } from "lucide-react";
import { toast } from "sonner";
import { openCompanyErp, setCompanyActive } from "@/actions/platform";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function CompanyRowActions({
  tenantId,
  companyName,
  active,
  compact = false,
}: {
  tenantId: string;
  companyName: string;
  active: boolean;
  /** Tighter icon buttons for the companies table row. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmNext, setConfirmNext] = useState<boolean | null>(null);
  const [applying, setApplying] = useState(false);
  const confirmLock = useRef(false);

  const iconSize = compact ? "icon-sm" : "icon";

  function openErp() {
    start(async () => {
      const result = await openCompanyErp(tenantId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      router.push("/");
    });
  }

  function toggleActive() {
    if (confirmLock.current) return;
    setConfirmNext(!active);
  }

  async function applyActive() {
    if (confirmNext === null || confirmLock.current) return;
    const next = confirmNext;
    confirmLock.current = true;
    setApplying(true);
    try {
      const result = await setCompanyActive(tenantId, next);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(next ? "Company activated" : "Company deactivated");
      router.refresh();
    } finally {
      confirmLock.current = false;
      setApplying(false);
    }
  }

  const openLabel = `Open ERP for ${companyName}`;
  const toggleLabel = active ? `Deactivate ${companyName}` : `Activate ${companyName}`;

  return (
    <div className={cn("flex items-center", compact ? "gap-1" : "gap-1.5")}>
      <Button
        type="button"
        size={iconSize}
        variant="outline"
        disabled={pending}
        onClick={openErp}
        aria-label={openLabel}
        title={openLabel}
        className="shrink-0"
      >
        <LogIn className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        size={iconSize}
        variant={active ? "ghost" : "outline"}
        disabled={pending || applying}
        onClick={toggleActive}
        aria-label={toggleLabel}
        title={toggleLabel}
        className={cn(
          "shrink-0",
          active &&
            "text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20"
        )}
      >
        {active ? (
          <Ban className="size-4" aria-hidden />
        ) : (
          <Power className="size-4" aria-hidden />
        )}
      </Button>
      <ConfirmDialog
        open={confirmNext !== null}
        onOpenChange={(open) => { if (!open && !confirmLock.current) setConfirmNext(null); }}
        title={confirmNext ? `Activate ${companyName}?` : `Deactivate ${companyName}?`}
        description={confirmNext
          ? `Users of ${companyName} will be able to sign in again.`
          : `Users of ${companyName} will be blocked from signing in. Their data is kept.`}
        confirmLabel={confirmNext ? "Activate" : "Deactivate"}
        confirmVariant={confirmNext ? "default" : "destructive"}
        pending={applying}
        onConfirm={applyActive}
      />
    </div>
  );
}

/** Pill-style "Enter" button used by the redesigned companies list. */
export function CompanyEnterButton({
  tenantId,
  companyName,
  className,
  label = "Enter",
}: {
  tenantId: string;
  companyName: string;
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Open ERP for ${companyName}`}
      onClick={() =>
        start(async () => {
          const result = await openCompanyErp(tenantId);
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          router.push("/");
        })
      }
      className={className}
    >
      {label}
      <ArrowRight className="size-4" aria-hidden />
    </button>
  );
}

/** Activate / deactivate sign-in with confirmation, rendered as a caller-styled button. */
export function CompanyActiveToggleButton({
  tenantId,
  companyName,
  active,
  className,
}: {
  tenantId: string;
  companyName: string;
  active: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [confirmNext, setConfirmNext] = useState<boolean | null>(null);
  const [applying, setApplying] = useState(false);

  async function apply() {
    if (confirmNext === null) return;
    const next = confirmNext;
    setApplying(true);
    try {
      const result = await setCompanyActive(tenantId, next);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(next ? "Company activated" : "Company deactivated");
      setConfirmNext(null);
      router.refresh();
    } finally {
      setApplying(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setConfirmNext(!active)}>
        {active ? "Deactivate sign-in" : "Activate sign-in"}
      </button>
      <ConfirmDialog
        open={confirmNext !== null}
        onOpenChange={(open) => {
          if (!open && !applying) setConfirmNext(null);
        }}
        title={confirmNext ? `Activate ${companyName}?` : `Deactivate ${companyName}?`}
        description={
          confirmNext
            ? `Users of ${companyName} will be able to sign in again.`
            : `Users of ${companyName} will be blocked from signing in. Their data is kept.`
        }
        confirmLabel={confirmNext ? "Activate" : "Deactivate"}
        confirmVariant={confirmNext ? "default" : "destructive"}
        pending={applying}
        onConfirm={apply}
      />
    </>
  );
}

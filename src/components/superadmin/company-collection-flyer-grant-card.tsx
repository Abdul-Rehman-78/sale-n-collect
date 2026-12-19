"use client";

import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { setSuperadminCollectionFlyerGrant } from "@/actions/superadmin-collection-flyer-grants";
import type { CollectionFlyerId } from "@/lib/collections/invoice-services";
import { cn } from "@/lib/utils";

const FLYER_ID = "mab-consultancy" satisfies CollectionFlyerId;
const FLYER_LABEL = "Professional tax & consultancy flyer";

const CARD =
  "min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

function GrantSwitch({
  checked,
  disabled,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (enabled: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        onCheckedChange(!checked);
      }}
      className={cn(
        "relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors before:absolute before:-inset-y-2 before:inset-x-0 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-[var(--color-forest)] dark:bg-primary" : "bg-muted-foreground/35",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute start-0.5 top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}

export function CompanyCollectionFlyerGrantCard({
  tenantId,
  initialFlyerId,
}: {
  tenantId: string;
  initialFlyerId: CollectionFlyerId | null;
}) {
  const router = useRouter();
  const [flyerId, setFlyerId] = useState<CollectionFlyerId | null>(initialFlyerId);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setFlyerId(initialFlyerId);
  }, [initialFlyerId]);

  const save = useCallback(
    async (next: CollectionFlyerId | null, previous: CollectionFlyerId | null) => {
      setPending(true);
      try {
        const result = await setSuperadminCollectionFlyerGrant(tenantId, next);
        if (!result.ok) {
          setFlyerId(previous);
          toast.error(result.message ?? "Could not save the invoice flyer.");
          return;
        }
        setFlyerId(result.flyerId);
        router.refresh({ feedback: "silent" });
      } catch {
        setFlyerId(previous);
        toast.error("Could not save the invoice flyer.");
      } finally {
        setPending(false);
      }
    },
    [router, tenantId],
  );

  return (
    <section id="company-collection-flyer" className={cn(CARD, "scroll-mt-6")}>
      <header className="border-b border-[var(--color-border-subtle)] px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold">Collection invoice page 2</h2>
        <p className="text-pretty text-sm text-muted-foreground">
          Off leaves every collection invoice as a single page, including print and WhatsApp PDF.
        </p>
      </header>
      <div className="flex items-center justify-between gap-4 p-4 sm:p-5">
        <span className="text-sm font-medium">{FLYER_LABEL}</span>
        <GrantSwitch
          checked={flyerId === FLYER_ID}
          disabled={pending}
          label={FLYER_LABEL}
          onCheckedChange={(enabled) => {
            const previous = flyerId;
            const next = enabled ? FLYER_ID : null;
            setFlyerId(next);
            void save(next, previous);
          }}
        />
      </div>
    </section>
  );
}

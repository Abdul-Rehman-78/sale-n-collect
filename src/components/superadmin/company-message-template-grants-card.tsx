"use client";

import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { setSuperadminMessageTemplateGrants } from "@/actions/superadmin-message-template-grants";
import { cn } from "@/lib/utils";

const MESSAGE_TEMPLATE_GRANT_IDS = [
  "document-followup",
  "document-followup-isp",
  "document-whatsapp",
] as const;
type MessageTemplateGrantId = (typeof MESSAGE_TEMPLATE_GRANT_IDS)[number];

const CARD =
  "min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

const GRANT_LABELS: Record<MessageTemplateGrantId, string> = {
  "document-followup": "Amekit Sales and Collect follow-up email",
  "document-followup-isp": "ISP Engineering email",
  "document-whatsapp": "WhatsApp document PDF",
};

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

export function CompanyMessageTemplateGrantsCard({
  tenantId,
  initialGrants,
}: {
  tenantId: string;
  initialGrants: MessageTemplateGrantId[];
}) {
  const router = useRouter();
  const [grants, setGrants] = useState<Set<MessageTemplateGrantId>>(() => new Set(initialGrants));
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setGrants(new Set(initialGrants));
  }, [initialGrants]);

  const saveGrants = useCallback(
    async (next: Set<MessageTemplateGrantId>) => {
      setPending(true);
      try {
        const ids = MESSAGE_TEMPLATE_GRANT_IDS.filter((id) => next.has(id));
        const result = await setSuperadminMessageTemplateGrants(tenantId, ids);
        if (!result.ok) {
          toast.error(result.message ?? "Could not save template grants.");
          return;
        }
        setGrants(new Set(result.grants));
        router.refresh({ feedback: "silent" });
      } catch {
        toast.error("Could not save template grants.");
      } finally {
        setPending(false);
      }
    },
    [router, tenantId],
  );

  const toggleGrant = useCallback(
    (id: MessageTemplateGrantId, enabled: boolean) => {
      const next = new Set(grants);
      if (enabled) next.add(id);
      else next.delete(id);
      setGrants(next);
      void saveGrants(next);
    },
    [grants, saveGrants],
  );

  return (
    <section id="company-message-templates" className={cn(CARD, "scroll-mt-6")}>
      <header className="border-b border-[var(--color-border-subtle)] px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold">Document messaging templates</h2>
        <p className="text-pretty text-sm text-muted-foreground">
          Applies to manual send only. Posted invoices and FBR emails keep the standard template.
        </p>
      </header>
      <ul className="divide-y divide-[var(--color-border-subtle)] p-4 sm:p-5">
        {MESSAGE_TEMPLATE_GRANT_IDS.map((id) => (
          <li key={id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <span className="text-sm font-medium">{GRANT_LABELS[id]}</span>
            <GrantSwitch
              checked={grants.has(id)}
              disabled={pending}
              label={GRANT_LABELS[id]}
              onCheckedChange={(enabled) => toggleGrant(id, enabled)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

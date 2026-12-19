"use client";

import { createContext, useCallback, useContext, useMemo, useState, useTransition, type ReactNode } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailPageSkeleton } from "./email-page-skeleton";
import { platformEmailHref, type OrgEmailSection, type PlatformEmailTab } from "./email-tabs";

/** The tab, organization and section a navigation is opening. */
export type EmailTabTarget = {
  tab: PlatformEmailTab;
  org?: string | null;
  section?: OrgEmailSection;
};

type EmailTabTransition = {
  /** The target while the navigation is pending, otherwise null. */
  pendingTarget: EmailTabTarget | null;
  navigate: (target: EmailTabTarget) => void;
};

const EmailTabTransitionContext = createContext<EmailTabTransition | null>(null);

/**
 * Pending state for the superadmin Email page's tab changes. The tab bar, the organization select
 * and the section tabs navigate through `navigate`. While the new URL loads, `pendingTarget` is set
 * and the body shows the skeleton for that target, straight away. This does not depend on
 * loading.tsx, which Next does not show for a change to search params only.
 */
export function EmailTabTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [target, setTarget] = useState<EmailTabTarget | null>(null);
  const [isPending, startTransition] = useTransition();
  const navigate = useCallback(
    (next: EmailTabTarget) => {
      setTarget(next);
      startTransition(() => {
        router.push(platformEmailHref(next.tab, { org: next.org, section: next.section }), { feedback: "local" });
      });
    },
    [router],
  );
  const value = useMemo<EmailTabTransition>(
    () => ({ pendingTarget: isPending ? target : null, navigate }),
    [isPending, target, navigate],
  );
  return <EmailTabTransitionContext.Provider value={value}>{children}</EmailTabTransitionContext.Provider>;
}

/**
 * Navigation for an Email page control. Inside the Email page's provider it sets the pending
 * state. Elsewhere (the company page's Email tab) it is an ordinary navigation, which keeps the
 * app's normal loading behavior.
 */
export function useEmailTabNavigation() {
  const context = useContext(EmailTabTransitionContext);
  const router = useRouter();
  const fallback = useCallback(
    (target: EmailTabTarget) =>
      router.push(
        platformEmailHref(target.tab, {
          org: target.org,
          section: target.section,
        }),
      ),
    [router],
  );
  return {
    pendingTarget: context?.pendingTarget ?? null,
    navigate: context?.navigate ?? fallback,
  };
}

/** Shows the skeleton for the pending target in place of the page body, or the body otherwise. */
export function EmailTabTransitionGate({ children }: { children: ReactNode }) {
  const context = useContext(EmailTabTransitionContext);
  const pending = context?.pendingTarget ?? null;
  if (!pending) return <>{children}</>;
  return (
    <EmailPageSkeleton
      tab={pending.tab}
      orgSelected={pending.tab === "organizations" && Boolean(pending.org)}
      withHeader={false}
    />
  );
}

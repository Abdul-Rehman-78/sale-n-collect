"use client";

import { useCallback, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";

export function useDocListNewNavigate(href: string, onBeforeNavigate?: () => void) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const navigate = useCallback(() => {
    if (pending) return;
    onBeforeNavigate?.();
    startTransition(() => {
      router.push(href);
    });
  }, [href, onBeforeNavigate, pending, router]);

  return { pending, navigate };
}

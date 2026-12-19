"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";
import { useGlobalLoading } from "./loading-provider";

export function LoadingActionForm({ children, ...props }: ComponentProps<"form">) {
  return <form {...props}><PendingContent>{children}</PendingContent></form>;
}
function PendingContent({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  useGlobalLoading(pending, "loading.signingOut");
  return <fieldset disabled={pending} className="contents">{children}</fieldset>;
}

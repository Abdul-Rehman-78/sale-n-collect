"use client";

import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { subscribeNavigationConfirm } from "@/components/sale-invoice/use-invoice-navigation-guard";

type Request = { message: string; proceed: () => void };

/** In-app replacement for the browser confirm used when leaving a dirty page. */
export function NavigationConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);

  useEffect(() => subscribeNavigationConfirm(setRequest), []);

  return (
    <ConfirmDialog
      open={request !== null}
      onOpenChange={(open) => { if (!open) setRequest(null); }}
      title="Leave this page?"
      description={request?.message}
      confirmLabel="Leave"
      cancelLabel="Stay"
      confirmVariant="destructive"
      onConfirm={() => {
        const proceed = request?.proceed;
        setRequest(null);
        proceed?.();
      }}
    />
  );
}

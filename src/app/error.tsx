"use client";

import { useEffect, useTransition } from "react";
import { loadingStore } from "@/lib/loading/loading-store";
import { useI18n } from "@/components/language-provider";
import { useGlobalLoading } from "@/components/loading/loading-provider";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  useGlobalLoading(pending);
  useEffect(() => { loadingStore.clearNavigation(); }, []);
  return <main className="grid min-h-dvh place-items-center bg-background p-6">
    <div className="max-w-sm text-center">
      <h1 className="text-xl font-semibold">{t("loading.errorTitle")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("loading.errorBody")}</p>
      <Button className="mt-5 min-h-11" disabled={pending} onClick={() => start(reset)}>{t("loading.retry")}</Button>
    </div>
  </main>;
}

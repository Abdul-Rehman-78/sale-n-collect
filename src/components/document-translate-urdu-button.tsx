"use client";

import { useState } from "react";
import { Languages } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { translateInvoiceUrdu } from "@/actions/invoice-urdu";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function DocumentTranslateUrduButton({
  documentId,
  className,
  disabled,
  onTranslated,
}: {
  documentId: string;
  className?: string;
  disabled?: boolean;
  onTranslated?: () => void;
}) {
  const { t, locale } = useI18n();
  const [loading, setLoading] = useState(false);

  if (locale !== "ur-ar") return null;

  return (
    <Button
      type="button"
      variant="outline"
      className={cn("invoice-button", className)}
      disabled={disabled || loading}
      onClick={() => {
        if (loading) return;
        setLoading(true);
        void translateInvoiceUrdu(documentId)
          .then((result) => {
            if (!result.ok) {
              toast.error(result.error);
              return;
            }
            if (result.warning) {
              toast.warning(result.warning.message);
            } else if (result.linesFilled || result.partyFilled) {
              toast.success(t("docWorkspace.translateInvoiceDone"));
            } else {
              toast.message(t("docWorkspace.translateInvoiceNothing"));
            }
            onTranslated?.();
          })
          .catch((error) => {
            toast.error(error instanceof Error ? error.message : t("docWorkspace.translateInvoiceFailed"));
          })
          .finally(() => setLoading(false));
      }}
    >
      {loading ? <Spinner className="size-4" /> : <Languages className="size-4" />}
      {t("docWorkspace.translateInvoice")}
    </Button>
  );
}

"use client";

import { ChevronDown } from "lucide-react";
import type { BrandedDocumentSendFooterDraft } from "@/actions/branded-document-send";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

const LOGO_MAX_BYTES = 500 * 1024;

export function BrandedDocumentSendFooterPanel({
  footer,
  disabled,
  onChange,
}: {
  footer: BrandedDocumentSendFooterDraft;
  disabled?: boolean;
  onChange: (next: BrandedDocumentSendFooterDraft) => void;
}) {
  const { t } = useI18n();

  function patch(partial: Partial<BrandedDocumentSendFooterDraft>) {
    onChange({ ...footer, ...partial });
  }

  function onLogoFile(file: File | null) {
    if (!file) return;
    if (file.size > LOGO_MAX_BYTES) {
      return;
    }
    if (/svg/i.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : null;
      if (result) patch({ logoDataUrl: result });
    };
    reader.readAsDataURL(file);
  }

  return (
    <details className="group rounded-xl border border-border bg-muted/30">
      <summary
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium md:min-h-0",
          "[&::-webkit-details-marker]:hidden",
        )}
      >
        <span>{t("brandedDocumentSend.senderDetails")}</span>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-border px-3 py-3">
        <FieldGroup className="gap-3">
          <Field>
            <FieldLabel>{t("brandedDocumentSend.footerLogo")}</FieldLabel>
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled}
              className="h-11 text-sm md:h-10"
              onChange={(e) => onLogoFile(e.target.files?.[0] ?? null)}
            />
            {footer.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={footer.logoDataUrl}
                alt=""
                className="mt-2 max-h-12 max-w-[8rem] object-contain"
              />
            ) : null}
          </Field>
          <Field>
            <FieldLabel>{t("brandedDocumentSend.footerName")}</FieldLabel>
            <Input
              value={footer.name}
              disabled={disabled}
              className="h-11 md:h-10"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("brandedDocumentSend.footerNtn")}</FieldLabel>
              <Input
                value={footer.ntn}
                disabled={disabled}
                className="h-11 md:h-10"
                data-ltr
                onChange={(e) => patch({ ntn: e.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel>{t("brandedDocumentSend.footerStrn")}</FieldLabel>
              <Input
                value={footer.strn}
                disabled={disabled}
                className="h-11 md:h-10"
                data-ltr
                onChange={(e) => patch({ strn: e.target.value })}
              />
            </Field>
          </div>
          <Field>
            <FieldLabel>{t("brandedDocumentSend.footerAddress")}</FieldLabel>
            <Input
              value={footer.address}
              disabled={disabled}
              className="h-11 md:h-10"
              onChange={(e) => patch({ address: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("brandedDocumentSend.footerProvince")}</FieldLabel>
            <Input
              value={footer.province}
              disabled={disabled}
              className="h-11 md:h-10"
              onChange={(e) => patch({ province: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("brandedDocumentSend.footerPhone")}</FieldLabel>
              <Input
                value={footer.phone}
                disabled={disabled}
                className="h-11 md:h-10"
                data-ltr
                onChange={(e) => patch({ phone: e.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel>{t("brandedDocumentSend.footerLandline")}</FieldLabel>
              <Input
                value={footer.landline}
                disabled={disabled}
                className="h-11 md:h-10"
                data-ltr
                onChange={(e) => patch({ landline: e.target.value })}
              />
            </Field>
          </div>
        </FieldGroup>
      </div>
    </details>
  );
}

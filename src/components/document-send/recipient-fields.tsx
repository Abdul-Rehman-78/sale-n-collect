"use client";

import { DocumentCcField } from "@/components/email/document-cc-field";
import { DocumentToField } from "@/components/email/document-to-field";
import { NotOnWhatsAppNotice } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { Input } from "@/components/ui/input";
import { ERP_FORM_FIELD, ErpFormField } from "@/components/ui/erp-form-dialog";
import { formatDisplayPhoneInput } from "@/lib/phone";
import { cn } from "@/lib/utils";

/** To + CC, the same everywhere: chips when the party has several saved addresses, one field otherwise. */
export function EmailRecipientFields({
  idPrefix,
  to,
  onToChange,
  toOptions,
  cc,
  defaultCc,
  ccReady,
  onCcChange,
  disabled,
  toInvalid,
  toPlaceholder = "accounts@company.pk",
}: {
  idPrefix: string;
  to: string;
  onToChange: (value: string) => void;
  /** The party's saved addresses. With two or more, To becomes a tick list. */
  toOptions: string[];
  cc: string[];
  defaultCc: string[];
  /** False until the company default CC has loaded, so the CC row does not flash. */
  ccReady: boolean;
  onCcChange: (value: string[]) => void;
  disabled?: boolean;
  toInvalid?: boolean;
  toPlaceholder?: string;
}) {
  return (
    <div className="space-y-3">
      <ErpFormField label="To" htmlFor={`${idPrefix}-to`} error={toInvalid ? "Enter a valid email address." : null}>
        {toOptions.length > 1 ? (
          <DocumentToField id={`${idPrefix}-to`} options={toOptions} value={to} onChange={onToChange} disabled={disabled} />
        ) : (
          <Input
            id={`${idPrefix}-to`}
            type="text"
            inputMode="email"
            autoComplete="off"
            disabled={disabled}
            value={to}
            onChange={(event) => onToChange(event.target.value)}
            placeholder={toPlaceholder}
            aria-invalid={toInvalid || undefined}
            className={ERP_FORM_FIELD}
          />
        )}
      </ErpFormField>
      {ccReady ? <DocumentCcField id={`${idPrefix}-cc`} value={cc} defaultValue={defaultCc} onChange={onCcChange} disabled={disabled} /> : null}
    </div>
  );
}

/** WhatsApp number with the same validation hint and "not on WhatsApp" notice everywhere. */
export function WhatsAppRecipientField({
  id,
  phone,
  onPhoneChange,
  valid,
  notOnWhatsApp,
  disabled,
  className,
}: {
  id: string;
  phone: string;
  onPhoneChange: (value: string) => void;
  valid: boolean;
  notOnWhatsApp?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const filled = Boolean(phone.trim());
  return (
    <div className={cn(className)}>
      <ErpFormField label="WhatsApp number" htmlFor={id} error={filled && !valid ? "Enter a valid mobile number." : null}>
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          disabled={disabled}
          value={phone}
          onChange={(event) => onPhoneChange(formatDisplayPhoneInput(event.target.value))}
          placeholder="03xx xxxxxxx"
          aria-invalid={filled && !valid ? true : undefined}
          className={ERP_FORM_FIELD}
        />
      </ErpFormField>
      {notOnWhatsApp ? <NotOnWhatsAppNotice className="mt-2" /> : null}
      {!filled ? <p className="mt-1.5 text-[12.5px] text-muted-foreground">No WhatsApp number saved for this customer. Enter one to send.</p> : null}
    </div>
  );
}

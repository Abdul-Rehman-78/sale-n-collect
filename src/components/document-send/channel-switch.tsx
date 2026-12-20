"use client";

import { Mail } from "lucide-react";
import { WhatsAppGlyph } from "@/components/collections/recurring/recurring-invoice-actions";
import { ErpAsideSegments } from "@/components/ui/erp-dialog-aside";
import { WHATSAPP_CHANNEL_ENABLED, type ChannelAvailability, type SendChannelMode } from "./send-channel";

/**
 * Email | WhatsApp | Both, on the forest panel. A channel that cannot be used is disabled with the reason as its
 * tooltip, and the reason is also written under the control so it is never a silent dead end.
 */
export function SendChannelSwitch({
  value,
  onChange,
  availability,
  allowBoth = true,
  label = "Send channel",
  emailLabel = "Email",
  whatsappLabel = "WhatsApp",
  bothLabel = "Both",
}: {
  value: SendChannelMode;
  onChange: (value: SendChannelMode) => void;
  availability: ChannelAvailability;
  allowBoth?: boolean;
  label?: string;
  emailLabel?: string;
  whatsappLabel?: string;
  bothLabel?: string;
}) {
  const whatsappOn = WHATSAPP_CHANNEL_ENABLED;
  const bothOk = whatsappOn && allowBoth && availability.email.available && availability.whatsapp.available;
  const options: { value: SendChannelMode; label: React.ReactNode; disabled?: boolean; title?: string }[] = [
    {
      value: "email",
      label: <><Mail className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />{emailLabel}</>,
      disabled: !availability.email.available,
      title: availability.email.reason,
    },
  ];
  if (whatsappOn) {
    options.splice(1, 0, {
      value: "whatsapp",
      label: <><WhatsAppGlyph className="size-4 shrink-0" />{whatsappLabel}</>,
      disabled: !availability.whatsapp.available,
      title: availability.whatsapp.reason,
    });
  }
  if (allowBoth && whatsappOn) {
    options.push({
      value: "both",
      label: bothLabel,
      disabled: !bothOk,
      title: bothOk ? undefined : availability.email.reason ?? availability.whatsapp.reason,
    });
  }
  const reasons = [
    !availability.email.available ? availability.email.reason : undefined,
    whatsappOn && !availability.whatsapp.available ? availability.whatsapp.reason : undefined,
  ].filter((reason): reason is string => Boolean(reason));

  return (
    <div className="flex flex-col gap-2.5">
      <ErpAsideSegments label={label} value={value} onChange={onChange} options={options} />
      {reasons.length ? (
        <ul className="space-y-1 text-[12.5px] leading-snug text-white/75">
          {reasons.map((reason, index) => <li key={`${index}-${reason}`}>{reason}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

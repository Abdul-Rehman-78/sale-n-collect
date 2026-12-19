"use client";

import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { cn } from "@/lib/utils";
import { partyAvatarSeed } from "@/lib/party-avatar-seed";

/**
 * Party (client) avatar for ERP lists, cards and dialogs: the WhatsApp inbox's Line Face avatar for that customer.
 *
 * A board or list mounts hundreds of these, most off screen, so each one is a lazy image that fades in over
 * its ERP palette colour (see WhatsAppContactAvatar).
 */
export function PartyAvatar({ name, phone, className }: { name: string; phone?: string | null; className?: string }) {
  return (
    <WhatsAppContactAvatar
      seed={partyAvatarSeed(phone, name)}
      label={name}
      size={36}
      className={cn("size-9", className)}
      lazy
      fade
    />
  );
}

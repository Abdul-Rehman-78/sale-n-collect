import { parsePkMobile } from "@/lib/phone-pk";

/**
 * Avatar seed for a collections party. The WhatsApp inbox seeds a contact's avatar by its
 * WhatsApp number (digits only), so a customer with a valid mobile gets the same avatar on the
 * inbox and on every collections page. Parties without one fall back to their name.
 */
export function partyAvatarSeed(phone: string | null | undefined, name: string): string {
  const parsed = parsePkMobile(phone);
  if (parsed.ok && !parsed.blank) return parsed.e164.replace(/\D/g, "");
  return name.trim() || "party";
}

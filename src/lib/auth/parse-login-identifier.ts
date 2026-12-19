import { z } from "zod";
import { parsePkMobile } from "@/lib/phone-pk";

export type ParsedLoginIdentifier =
  | { ok: true; kind: "email"; value: string }
  | { ok: true; kind: "phone"; value: string };

const EMAIL_MESSAGE = "Enter a valid email address.";
const PHONE_MESSAGE =
  "Enter a valid mobile number with country code (e.g. +92 300 1234567) or your work email.";

/**
 * Sign-in identifier: an email, or a mobile number normalized to E.164.
 * Local entry still detects Pakistan and Saudi mobiles. A leading + accepts any country.
 */
export function parseLoginIdentifier(raw: string): ParsedLoginIdentifier | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter your email or mobile number." };
  }

  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    if (!z.string().email().safeParse(email).success) {
      return { ok: false, error: EMAIL_MESSAGE };
    }
    return { ok: true, kind: "email", value: email };
  }

  const phone = parsePkMobile(trimmed);
  if (!phone.ok || phone.blank) {
    return { ok: false, error: PHONE_MESSAGE };
  }
  return { ok: true, kind: "phone", value: phone.e164 };
}

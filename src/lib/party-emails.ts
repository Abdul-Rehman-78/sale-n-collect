import { mergeAddressLists } from "@/lib/email-center/company-mail-defaults";
import { isValidEmail } from "@/lib/document-email/recipients";

/** Most email addresses one client or vendor can hold (primary plus extras). */
export const MAX_PARTY_EMAILS = 10;

type PartyEmailSource = {
  email?: string | null;
  additionalEmails?: readonly string[] | null;
};

/** The party's valid addresses, primary first, without case-insensitive duplicates. */
export function partyEmailList(party: PartyEmailSource | null | undefined): string[] {
  if (!party) return [];
  return mergeAddressLists([party.email ?? ""], party.additionalEmails ?? []).filter(isValidEmail);
}

/** Splits an edited address list into the primary column and the extras column. */
export function splitPartyEmails(list: readonly string[]): { email: string; additionalEmails: string[] } {
  const [email = "", ...rest] = mergeAddressLists(list);
  return { email, additionalEmails: rest };
}

/** Addresses in the list that are not valid emails. */
export function invalidPartyEmails(list: readonly string[]): string[] {
  return list.map((a) => a.trim()).filter((a) => a && !isValidEmail(a));
}

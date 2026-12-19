import { validateCnic, validateNtn } from "@/lib/format";

/** What is wrong with a client or vendor record before it can be used on an FBR invoice. */
export type PartyIssue = "ntn-missing" | "ntn-format" | "province" | "address";

export const PARTY_ISSUE_SHORT: Record<PartyIssue, string> = {
  "ntn-missing": "NTN missing",
  "ntn-format": "NTN format",
  province: "No province",
  address: "No address",
};

export const PARTY_ISSUE_LONG: Record<PartyIssue, string> = {
  "ntn-missing": "Registered parties need an NTN or CNIC",
  "ntn-format": "NTN should be 7 digits (1234567-8) or a 13-digit CNIC",
  province: "Choose a province",
  address: "Add an address",
};

export type PartyReadinessInput = {
  registrationType?: unknown;
  ntn?: unknown;
  cnic?: unknown;
  province?: unknown;
  address?: unknown;
};

function text(value: unknown) {
  return value == null ? "" : String(value).trim();
}

/** Why a record is not FBR-ready yet. An empty list means NTN, province and address are all in place. */
export function partyIssues(row: PartyReadinessInput): PartyIssue[] {
  const issues: PartyIssue[] = [];
  const registered = text(row.registrationType) !== "Unregistered";
  const ntn = text(row.ntn);
  const cnic = text(row.cnic);

  if (ntn) {
    if (!validateNtn(ntn)) issues.push("ntn-format");
  } else if (registered && !cnic) {
    issues.push("ntn-missing");
  } else if (cnic && !validateCnic(cnic)) {
    issues.push("ntn-format");
  }
  if (!text(row.province)) issues.push("province");
  if (!text(row.address)) issues.push("address");
  return issues;
}

export function partyIssueSummary(issues: PartyIssue[]) {
  return issues.map((issue) => PARTY_ISSUE_SHORT[issue]).join(" · ");
}

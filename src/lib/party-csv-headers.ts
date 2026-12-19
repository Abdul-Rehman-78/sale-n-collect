export const PARTY_CSV_HEADERS = [
  "Name",
  "NTN",
  "CNIC",
  "STRN",
  "Registration",
  "Province",
  "Phone",
  "Address",
] as const;

export const PARTY_RENTAL_CSV_HEADERS = [
  ...PARTY_CSV_HEADERS,
  "Property no.",
  "Monthly rent",
] as const;

export function partyCsvHeaders(includeRental = false): readonly string[] {
  return includeRental ? PARTY_RENTAL_CSV_HEADERS : PARTY_CSV_HEADERS;
}

export type PartyCsvKind = "customer" | "vendor";

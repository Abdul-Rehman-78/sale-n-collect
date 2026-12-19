const BANK_FIELD_LABELS = {
  bank_name: /^(?:bank(?:\s+name)?)\s*:\s*/i,
  account_title: /^(?:account\s+)?title\s*:\s*/i,
  account_number: /^(?:account\s+)?(?:number|no\.?)\s*:\s*/i,
  iban_number: /^(?:iban(?:\s*(?:number|no\.?))?|international\s+bank\s+account\s+number)\s*:\s*/i,
} as const;

export type CompanyBankTemplateValues = {
  bank_name: string;
  account_title: string;
  account_number: string;
  iban_number: string;
};

function cleanLine(value: string) {
  return value.replace(/\t/g, " ").replace(/ {5,}/g, " ").trim();
}

export function companyBankTemplateValues(raw: string): CompanyBankTemplateValues {
  const lines = raw
    .split(/\r?\n/)
    .map(cleanLine)
    .filter(Boolean);
  const read = (field: keyof typeof BANK_FIELD_LABELS) => {
    const pattern = BANK_FIELD_LABELS[field];
    const line = lines.find((entry) => pattern.test(entry));
    return line ? cleanLine(line.replace(pattern, "")) : "";
  };
  const bankName = read("bank_name") || lines.find((entry) =>
    !Object.values(BANK_FIELD_LABELS).some((pattern) => pattern.test(entry)),
  ) || "";

  return {
    bank_name: bankName,
    account_title: read("account_title"),
    account_number: read("account_number"),
    iban_number: read("iban_number"),
  };
}

/** WhatsApp template text parameters must be single-line values. */
export function normalizeInboxTemplateParameter(value: string, key = "") {
  const separator = key === "bank_details" ? " · " : " ";
  return value
    .replace(/\t/g, " ")
    .replace(/\r\n?|\n/g, "\n")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean)
    .join(separator)
    .trim();
}

export function flattenedCompanyBankDetails(raw: string) {
  return normalizeInboxTemplateParameter(raw, "bank_details");
}

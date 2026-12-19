/**
 * Plain-language guide for PRAL error codes shown in the Insights FBR queue.
 * Wording follows error-codes-reference.md and FBR_DI_API_Technical_Specification (v1.12).
 * Unknown codes fall back to the message PRAL returned.
 */
export type FbrErrorGuide = {
  code: string;
  title: string;
  meaning: string;
  nextStep: string;
};

const GUIDES: Record<string, Omit<FbrErrorGuide, "code">> = {
  "03": {
    title: "Request format rejected",
    meaning: "FBR could not read the invoice request body.",
    nextStep: "Check the buyer NTN (7 digits), the invoice date and the line fields. If all look right, contact support.",
  },
  "0002": {
    title: "Buyer NTN or CNIC format",
    meaning: "The buyer NTN or CNIC does not have the required length.",
    nextStep: "Correct the buyer NTN (7 digits) or CNIC (13 digits) on the party, then retry.",
  },
  "0010": {
    title: "Buyer name missing",
    meaning: "The buyer name is empty on the invoice.",
    nextStep: "Add the buyer name on the party, then retry.",
  },
  "0019": {
    title: "HS code missing",
    meaning: "A line has no HS code.",
    nextStep: "Add the HS code to every line, then retry.",
  },
  "0044": {
    title: "HS code missing",
    meaning: "A line has no HS code.",
    nextStep: "Add the HS code to every line, then retry.",
  },
  "0046": {
    title: "Tax rate missing or wrong for sale type",
    meaning: "The rate on a line is empty or is not the rate FBR allows for the selected sale type.",
    nextStep: "Re-select the sale type on the line so the rate fills in, then retry.",
  },
  "0052": {
    title: "HS code does not fit the sale type",
    meaning: "The HS code on a line is not valid for the sale type chosen for that line.",
    nextStep: "Match the HS code to the line's sale type (or the sale type to the HS code), then retry.",
  },
  "0053": {
    title: "Buyer registration type differs from FBR",
    meaning: "The buyer's registered or unregistered status does not match what FBR holds for that NTN or CNIC.",
    nextStep: "Open the buyer and set the registration type to match FBR, then retry.",
  },
  "0058": {
    title: "Buyer and seller are the same",
    meaning: "The buyer NTN or CNIC equals the seller's.",
    nextStep: "Choose a different buyer from the seller.",
  },
  "0077": {
    title: "SRO or schedule number missing",
    meaning: "A reduced rate needs an SRO or schedule number.",
    nextStep: "Add the SRO or schedule number on the line, then retry.",
  },
  "0078": {
    title: "Item serial number missing",
    meaning: "A line has no item serial number.",
    nextStep: "Add the item serial number on the line, then retry.",
  },
  "0079": {
    title: "5% rate not allowed for this value",
    meaning: "The 5% rate is not allowed when the line value is above PKR 20,000.",
    nextStep: "Use the rate that applies to this line value, then retry.",
  },
  "0097": {
    title: "KG unit required for this HS code",
    meaning: "This HS code only accepts kilograms.",
    nextStep: "Set the line UoM to KG, then retry.",
  },
  "0099": {
    title: "UoM not allowed for HS code",
    meaning: "The unit of measure is not allowed for the line's HS code.",
    nextStep: "Use a UoM listed for this HS code, then retry.",
  },
  "0005": {
    title: "Invoice date format",
    meaning: "The invoice date is not in the required format.",
    nextStep: "Check the invoice date, then retry.",
  },
  "0043": {
    title: "Invoice date format",
    meaning: "The invoice date is not in the required format.",
    nextStep: "Check the invoice date, then retry.",
  },
  "0113": {
    title: "Invoice date format",
    meaning: "The invoice date is not in the required format.",
    nextStep: "Check the invoice date, then retry.",
  },
  "0088": {
    title: "Invoice number format",
    meaning: "The invoice number has characters FBR does not accept.",
    nextStep: "Use letters, numbers and single hyphens in the invoice number, then retry.",
  },
  "0173": {
    title: "Invoice number format",
    meaning: "The invoice number has characters FBR does not accept.",
    nextStep: "Use letters, numbers and single hyphens in the invoice number, then retry.",
  },
  "0300": {
    title: "Invalid numeric value on a line",
    meaning: "A quantity, rate or amount is empty, negative or not a number.",
    nextStep: "Check quantity, rate and amounts on each line, then retry.",
  },
  "0302": {
    title: "Too many decimal places",
    meaning: "A line amount has more decimal places than FBR allows.",
    nextStep: "Round the line amounts to two decimal places, then retry.",
  },
  "0401": {
    title: "Seller NTN does not match FBR token",
    meaning: "The FBR token saved for this company belongs to a different NTN.",
    nextStep: "Check the company's FBR token in FBR settings. Resubmitting will fail until it is fixed.",
  },
  "0402": {
    title: "Buyer NTN does not match FBR token",
    meaning: "The buyer NTN is not registered under the FBR token in use.",
    nextStep: "Check the buyer NTN and the company's FBR token, then retry.",
  },
  "0204": {
    title: "Sale type does not match sandbox scenario",
    meaning: "A line's sale type does not match the sandbox test scenario selected for the invoice.",
    nextStep: "Set the line sale type to the one the scenario needs, then retry.",
  },
  "0205": {
    title: "Sandbox scenario does not fit the buyer",
    meaning: "The selected sandbox scenario is not valid for this buyer's registration profile.",
    nextStep: "Pick a scenario that fits the buyer, or change the buyer, then retry.",
  },
};

export function fbrErrorGuide(code: string, fallbackMessage = ""): FbrErrorGuide {
  const guide = GUIDES[code];
  if (guide) return { code, ...guide };
  return {
    code,
    title: `FBR error ${code}`,
    meaning: fallbackMessage || "FBR rejected this invoice with this error code.",
    nextStep: "Open the invoice, read its FBR audit trail, correct the field it names, then retry from the invoice.",
  };
}

/** Guide for invoices where FBR gave no error code in recent logs. */
export const NO_CODE_GUIDE: FbrErrorGuide = {
  code: "",
  title: "No error code recorded",
  meaning: "FBR rejected or did not answer, and no PRAL code was saved in the last 90 days of logs.",
  nextStep: "Open the invoice and read its FBR audit trail. Retry only if it shows a timeout or network error.",
};

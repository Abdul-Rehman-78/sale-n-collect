/** English copy for the company WhatsApp card. Spread into the English dictionary. */
export const COMPANY_WHATSAPP_EN = {
  "company.whatsapp.title": "WhatsApp",
  "company.whatsapp.subtitle":
    "Invites, welcome messages, document PDFs, and collection invoices use this account.",
  "company.whatsapp.source": "Sending account",
  "company.whatsapp.platform": "Amekit Sales and Collect WhatsApp",
  "company.whatsapp.own": "This company's Meta account",
  "company.whatsapp.platformSummary": "Sending from the Amekit Sales and Collect WhatsApp number.",
  "company.whatsapp.ownSummary": "Sending from this company's WhatsApp number.",
  "company.whatsapp.number": "Sending number",
  "company.whatsapp.wabaId": "WhatsApp Business Account ID",
  "company.whatsapp.phoneNumberId": "Phone number ID",
  "company.whatsapp.displayNumber": "Display phone number",
  "company.whatsapp.accessToken": "Access token",
  "company.whatsapp.accessTokenKept": "Leave blank to keep the saved token.",
  "company.whatsapp.health": "Connection",
  "company.whatsapp.healthUnknown": "Not tested",
  "company.whatsapp.healthReady": "Ready",
  "company.whatsapp.healthFailing": "Needs attention",
  "company.whatsapp.lastVerified": "Last tested",
  "company.whatsapp.neverVerified": "Not tested yet",
  "company.whatsapp.test": "Test connection",
  "company.whatsapp.testing": "Testing…",
  "company.whatsapp.save": "Save",
  "company.whatsapp.saving": "Saving…",
  "company.whatsapp.reveal": "Show token",
  "company.whatsapp.revealTitle": "Show access token",
  "company.whatsapp.revealBody": "Enter your password to view the saved token.",
  "company.whatsapp.revealPassword": "Password",
  "company.whatsapp.remove": "Remove saved account",
  "company.whatsapp.removeTitle": "Remove the saved Meta account?",
  "company.whatsapp.removeBody":
    "Sends go back to Amekit Sales and Collect WhatsApp. The saved token is deleted.",
  "company.whatsapp.readOnly": "A platform administrator manages this WhatsApp account.",
  "company.whatsapp.readOnlyStaff": "You can view this WhatsApp account. A company admin can change it.",
  "company.whatsapp.templatesNote":
    "The Meta account needs approved templates named jadeedx_invite, erp_welcome, erp_document_pdf, erp_party_document, erp_payment_thanks, and erp_payment_thanks_partial (each with an English and an Urdu version).",
  "company.whatsapp.saved": "WhatsApp settings saved.",
  "company.whatsapp.savedCredentials": "A Meta access token is saved.",
  "company.whatsapp.owner": "Who can edit",
  "company.whatsapp.ownerAdmin": "Company admin manages",
  "company.whatsapp.ownerSuperadmin": "Superadmin manages",
} as const;

export type CompanyWhatsAppLabels = {
  title: string;
  subtitle: string;
  source: string;
  platform: string;
  own: string;
  platformSummary: string;
  ownSummary: string;
  number: string;
  wabaId: string;
  phoneNumberId: string;
  displayNumber: string;
  accessToken: string;
  accessTokenKept: string;
  health: string;
  healthUnknown: string;
  healthReady: string;
  healthFailing: string;
  lastVerified: string;
  neverVerified: string;
  test: string;
  testing: string;
  save: string;
  saving: string;
  reveal: string;
  revealTitle: string;
  revealBody: string;
  revealPassword: string;
  remove: string;
  removeTitle: string;
  removeBody: string;
  readOnly: string;
  readOnlyStaff: string;
  templatesNote: string;
  saved: string;
  savedCredentials: string;
  owner: string;
  ownerAdmin: string;
  ownerSuperadmin: string;
};

export function companyWhatsAppLabels(read: (key: keyof typeof COMPANY_WHATSAPP_EN) => string): CompanyWhatsAppLabels {
  return {
    title: read("company.whatsapp.title"),
    subtitle: read("company.whatsapp.subtitle"),
    source: read("company.whatsapp.source"),
    platform: read("company.whatsapp.platform"),
    own: read("company.whatsapp.own"),
    platformSummary: read("company.whatsapp.platformSummary"),
    ownSummary: read("company.whatsapp.ownSummary"),
    number: read("company.whatsapp.number"),
    wabaId: read("company.whatsapp.wabaId"),
    phoneNumberId: read("company.whatsapp.phoneNumberId"),
    displayNumber: read("company.whatsapp.displayNumber"),
    accessToken: read("company.whatsapp.accessToken"),
    accessTokenKept: read("company.whatsapp.accessTokenKept"),
    health: read("company.whatsapp.health"),
    healthUnknown: read("company.whatsapp.healthUnknown"),
    healthReady: read("company.whatsapp.healthReady"),
    healthFailing: read("company.whatsapp.healthFailing"),
    lastVerified: read("company.whatsapp.lastVerified"),
    neverVerified: read("company.whatsapp.neverVerified"),
    test: read("company.whatsapp.test"),
    testing: read("company.whatsapp.testing"),
    save: read("company.whatsapp.save"),
    saving: read("company.whatsapp.saving"),
    reveal: read("company.whatsapp.reveal"),
    revealTitle: read("company.whatsapp.revealTitle"),
    revealBody: read("company.whatsapp.revealBody"),
    revealPassword: read("company.whatsapp.revealPassword"),
    remove: read("company.whatsapp.remove"),
    removeTitle: read("company.whatsapp.removeTitle"),
    removeBody: read("company.whatsapp.removeBody"),
    readOnly: read("company.whatsapp.readOnly"),
    readOnlyStaff: read("company.whatsapp.readOnlyStaff"),
    templatesNote: read("company.whatsapp.templatesNote"),
    saved: read("company.whatsapp.saved"),
    savedCredentials: read("company.whatsapp.savedCredentials"),
    owner: read("company.whatsapp.owner"),
    ownerAdmin: read("company.whatsapp.ownerAdmin"),
    ownerSuperadmin: read("company.whatsapp.ownerSuperadmin"),
  };
}

export const COMPANY_WHATSAPP_LABELS_EN = companyWhatsAppLabels((key) => COMPANY_WHATSAPP_EN[key]);

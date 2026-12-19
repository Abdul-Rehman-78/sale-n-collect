export type CommandSearchScope =
  | "all"
  | "pages"
  | "documents"
  | "parties"
  | "items"
  | "collections"
  | "actions"
  | "ai"
  | "companies";

export type CommandSearchMode = "erp" | "platform";

export type CommandDocumentHit = {
  id: string;
  type: string;
  typeTitle: string;
  number: string;
  date: string;
  partyName: string;
  status: string;
  fbrStatus: string;
  cancelled: boolean;
  grandTotal: number;
  href: string;
  printHref: string;
  canPrint: boolean;
};

export type CommandPartyHit = {
  id: string;
  kind: "customer" | "vendor";
  name: string;
  ntn: string;
  phone: string;
  email: string;
  href: string;
};

export type CommandItemHit = {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  hsCode: string;
  saleRate: number;
  taxRate: number;
  href: string;
};

export type CommandReceivableHit = {
  id: string;
  referenceNo: string;
  partyName: string;
  status: string;
  overdue: boolean;
  outstanding: number;
  dueDate: string | null;
  href: string;
};

export type CommandWhatsAppHit = {
  id: string;
  name: string;
  recipient: string;
  preview: string;
  needsHuman: boolean;
  lastMessageAt: string | null;
  href: string;
};

export type CommandHsHit = {
  hsCode: string;
  description: string;
};

export type CommandCompanyHit = {
  id: string;
  tenantId: string;
  name: string;
  ntn: string;
  email: string;
  active: boolean;
  href: string;
};

export type CommandSearchResponse = {
  query: string;
  documents: CommandDocumentHit[];
  parties: CommandPartyHit[];
  items: CommandItemHit[];
  receivables: CommandReceivableHit[];
  conversations: CommandWhatsAppHit[];
  hsCodes: CommandHsHit[];
  companies: CommandCompanyHit[];
};

export function emptyCommandSearchResponse(query = ""): CommandSearchResponse {
  return {
    query,
    documents: [],
    parties: [],
    items: [],
    receivables: [],
    conversations: [],
    hsCodes: [],
    companies: [],
  };
}

export type NavItem = { href: string; label: string };
export type NavGroup = { id: string; label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  { id: "whatsapp", label: "WhatsApp Inbox", items: [{ href: "/whatsapp/inbox", label: "WhatsApp Inbox" }] },
  {
    id: "main",
    label: "Main",
    items: [
      { href: "/", label: "Dashboard" },
    ],
  },
  {
    id: "email",
    label: "Email",
    items: [
      { href: "/email/inbox", label: "Email Inbox" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      { href: "/settings/profile", label: "Profile" },
      { href: "/settings/company", label: "My Company" },
      { href: "/settings/usage", label: "Usage" },
      { href: "/settings/ai", label: "AI" },
      { href: "/settings/email", label: "Email" },
      { href: "/settings/approvals", label: "Platform Approvals" },
      { href: "/maintain/users", label: "Users & Roles" },
      { href: "/settings/access", label: "Access control" },
      { href: "/maintain/print-formats", label: "Print Formats" },
      { href: "/settings/language", label: "Language" },
    ],
  },
  {
    id: "maintain",
    label: "Maintain",
    items: [
      { href: "/maintain/clients", label: "Clients" },
      { href: "/maintain/vendors", label: "Vendors" },
      { href: "/maintain/items", label: "Items/Products" },
      { href: "/add-inventory", label: "Add/Edit Inventory" },
      { href: "/maintain/import", label: "Import" },
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    items: [
      { href: "/purchases/import", label: "Import" },
      { href: "/docs/purchase_order", label: "Purchase Order" },
      { href: "/docs/goods_receipt", label: "Goods Receipt (GRN)" },
      { href: "/docs/purchase_invoice", label: "Purchase Invoice" },
      { href: "/docs/purchase_return", label: "Purchase Return" },
      { href: "/docs/purchase_invoice_nontax", label: "Non-Tax Purchase Invoice" },
      { href: "/docs/purchase_return_nontax", label: "Non-Tax Purchase Return" },
      { href: "/docs/import_purchase", label: "Import Purchase Invoice" },
    ],
  },
  {
    id: "sales",
    label: "Sales",
    items: [
      { href: "/sales/import", label: "Import" },
      { href: "/docs/sale_quotation", label: "Quotation" },
      { href: "/docs/sale_order", label: "Sale Order" },
      { href: "/docs/delivery_challan", label: "Delivery Challan" },
      { href: "/docs/sale_invoice", label: "Sale Invoice" },
      { href: "/docs/sale_invoice_nontax", label: "Non-Tax Sale Invoice" },
      { href: "/docs/sale_return", label: "Sale Return" },
    ],
  },
  {
    id: "collections",
    label: "Collections",
    items: [
      { href: "/collections/receivables", label: "Pending Cash List" },
      { href: "/collections/quotations", label: "Quotations" },
      { href: "/collections/board", label: "Collection Board" },
      { href: "/collections/parents", label: "Parent groups" },
      { href: "/collections/recurring", label: "Recurring Invoicing" },
      { href: "/collections/whatsapp", label: "WhatsApp Billing" },
      { href: "/collections/email", label: "Email Billing" },
      { href: "/collections/import", label: "Import" },
      { href: "/collections/bank-statements", label: "Bank Statement" },
      { href: "/collections/templates", label: "Invoice Templates" },
    ],
  },
  {
    id: "salary",
    label: "Salary",
    items: [
      { href: "/hr/staff", label: "Staff" },
      { href: "/hr/advances", label: "Advance" },
      { href: "/hr/overtime", label: "Overtime" },
      { href: "/hr/loans", label: "Loan" },
      { href: "/hr/payroll", label: "Payroll Run" },
      { href: "/hr/settlements", label: "Final Settlement" },
    ],
  },
];

export const MOBILE_TABS = [
  { href: "/", label: "Home", match: (p: string) => p === "/" },
  { href: "/docs/sale_invoice", label: "Sales", match: (p: string) => p.startsWith("/docs/sale") },
  { href: "/docs/purchase_invoice", label: "Purchases", match: (p: string) => p.startsWith("/docs/purchase") || p.startsWith("/docs/goods") || p.startsWith("/docs/import") },
] as const;

export const DOCUMENT_META: Record<
  string,
  {
    title: string;
    partyKind?: "customer" | "vendor";
    fiscalize?: boolean;
    stock?: "out" | "in" | "none";
    convertTo?: string;
    taxDefault?: boolean;
    /** Short guidance shown on the document list page. */
    listHint?: string;
  }
> = {
  sale_quotation: { title: "Quotation", partyKind: "customer", convertTo: "sale_order" },
  sale_order: { title: "Sale Order", partyKind: "customer", convertTo: "delivery_challan" },
  delivery_challan: { title: "Delivery Challan", partyKind: "customer", stock: "out", convertTo: "sale_invoice" },
  sale_invoice: { title: "Sale Invoice", partyKind: "customer", fiscalize: true, stock: "out" },
  sale_invoice_nontax: { title: "Non-Tax Sale Invoice", partyKind: "customer", fiscalize: true, stock: "out", taxDefault: false },
  sale_return: { title: "Sale Return", partyKind: "customer", fiscalize: true, stock: "in" },
  purchase_order: {
    title: "Purchase Order",
    partyKind: "vendor",
    convertTo: "goods_receipt",
    listHint:
      "Optional first step when you order stock in advance. For a direct market buy with a bill, use Purchase Invoice instead.",
  },
  goods_receipt: {
    title: "Goods Receipt",
    partyKind: "vendor",
    stock: "in",
    convertTo: "purchase_invoice",
    listHint: "Record stock received against a purchase order before you enter the vendor’s invoice.",
  },
  purchase_invoice: {
    title: "Purchase Invoice",
    partyKind: "vendor",
    stock: "in",
    listHint:
      "Vendor tax invoice — use when you buy from a market or shop and the bill shows sales tax. Flow: PO → GRN → here, or enter directly.",
  },
  purchase_return: {
    title: "Purchase Return",
    partyKind: "vendor",
    stock: "out",
    listHint: "Return goods to the vendor against a posted purchase invoice.",
  },
  purchase_invoice_nontax: {
    title: "Non-Tax Purchase Invoice",
    partyKind: "vendor",
    stock: "in",
    taxDefault: false,
    listHint: "Simple cash or market purchases with no sales tax on the receipt.",
  },
  purchase_return_nontax: {
    title: "Non-Tax Purchase Return",
    partyKind: "vendor",
    stock: "out",
    taxDefault: false,
    listHint: "Return goods recorded on a non-tax purchase invoice.",
  },
  import_purchase: {
    title: "Import Purchase Invoice",
    partyKind: "vendor",
    stock: "in",
    listHint: "Imported goods with customs and import-related charges.",
  },
  purchase_requisition: { title: "Purchase Requisition" },
  inward_gate_pass: { title: "Inward Gate Pass", stock: "in" },
  outward_gate_pass: { title: "Outward Gate Pass", stock: "out" },
  production_order: { title: "Production Order" },
  material_issue: { title: "Material Issue", stock: "out" },
  production_receipt: { title: "Production Receipt", stock: "in" },
  stock_adjust: { title: "Add/Reduce Stock" },
  stock_transfer: { title: "Stock Transfer" },
  opening_balance: { title: "Opening Balance" },
};

export const PREFIX: Record<string, string> = {
  sale_quotation: "QT",
  sale_order: "SO",
  delivery_challan: "DC",
  sale_invoice: "SI",
  sale_invoice_nontax: "NTS",
  sale_return: "SR",
  purchase_order: "PO",
  goods_receipt: "GRN",
  purchase_invoice: "PI",
  purchase_return: "PR",
  purchase_invoice_nontax: "NTP",
  purchase_return_nontax: "NPR",
  import_purchase: "IMP",
  purchase_requisition: "REQ",
  inward_gate_pass: "IGP",
  outward_gate_pass: "OGP",
  production_order: "PRD",
  material_issue: "MIS",
  production_receipt: "PRC",
  stock_adjust: "ADJ",
  stock_transfer: "TRF",
  opening_balance: "OB",
};

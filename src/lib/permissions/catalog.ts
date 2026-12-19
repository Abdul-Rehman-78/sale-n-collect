import { DOCUMENT_META, NAV_GROUPS } from "@/lib/nav";

export type PermissionKind = "view" | "action";

export type PermissionCatalogEntry = {
  key: PermissionKey;
  groupId: string;
  label: string;
  kind: PermissionKind;
  parentViewKey?: PermissionKey;
  href?: string;
  /** When true, a company with no policy row yet (or staff with no assignment row) gets this key. */
  defaultEnabled?: boolean;
};

declare const permissionKeyBrand: unique symbol;
export type PermissionKey = string & { readonly [permissionKeyBrand]: true };

function pk(id: string): PermissionKey {
  return id as PermissionKey;
}

function view(
  key: string,
  groupId: string,
  label: string,
  href: string,
): PermissionCatalogEntry {
  return { key: pk(key), groupId, label, kind: "view", href };
}

function action(
  key: string,
  groupId: string,
  label: string,
  parentViewKey: string,
): PermissionCatalogEntry {
  return {
    key: pk(key),
    groupId,
    label,
    kind: "action",
    parentViewKey: pk(parentViewKey),
  };
}

function masterCud(
  slug: string,
  groupId: string,
  label: string,
  href: string,
): PermissionCatalogEntry[] {
  const base = `maintain.${slug}`;
  return [
    view(`${base}.view`, groupId, label, href),
    action(`${base}.create`, groupId, `${label} — create`, `${base}.view`),
    action(`${base}.update`, groupId, `${label} — update`, `${base}.view`),
    action(`${base}.delete`, groupId, `${label} — delete`, `${base}.view`),
  ];
}

const DOC_GROUP: Record<string, string> = {
  sale_quotation: "sales",
  sale_order: "sales",
  delivery_challan: "sales",
  sale_invoice: "sales",
  sale_invoice_nontax: "sales",
  sale_return: "sales",
  purchase_order: "purchases",
  goods_receipt: "purchases",
  purchase_invoice: "purchases",
  purchase_return: "purchases",
  purchase_invoice_nontax: "purchases",
  purchase_return_nontax: "purchases",
  import_purchase: "purchases",
  purchase_requisition: "store",
  inward_gate_pass: "store",
  outward_gate_pass: "store",
  production_order: "store",
  material_issue: "store",
  production_receipt: "store",
  stock_adjust: "store",
  stock_transfer: "store",
  opening_balance: "maintain",
};

function documentPermissions(
  type: string,
  groupId: string,
  title: string,
  href: string,
): PermissionCatalogEntry[] {
  const prefix = DOC_GROUP[type];
  if (!prefix) {
    throw new Error(`Missing DOC_GROUP for ${type}`);
  }
  const base = `${prefix}.${type}`;
  const meta = DOCUMENT_META[type];
  const entries: PermissionCatalogEntry[] = [
    view(`${base}.view`, groupId, title, href),
    action(`${base}.create`, groupId, `${title} — create`, `${base}.view`),
    action(`${base}.update`, groupId, `${title} — update`, `${base}.view`),
    action(`${base}.post`, groupId, `${title} — post`, `${base}.view`),
    action(`${base}.print`, groupId, `${title} — print`, `${base}.view`),
    action(`${base}.export`, groupId, `${title} — export`, `${base}.view`),
    action(`${base}.cancel`, groupId, `${title} — cancel`, `${base}.view`),
    action(`${base}.delete`, groupId, `${title} — delete`, `${base}.view`),
  ];
  if (meta?.convertTo) {
    entries.push(
      action(`${base}.convert`, groupId, `${title} — convert`, `${base}.view`),
    );
  }
  if (meta?.fiscalize) {
    entries.push(
      action(`${base}.fiscalize`, groupId, `${title} — fiscalize`, `${base}.view`),
    );
  }
  return entries;
}

const catalogParts: PermissionCatalogEntry[] = [
  // —— Main ——
  view("whatsapp.inbox.view", "whatsapp", "WhatsApp Inbox", "/whatsapp/inbox"),
  action("whatsapp.inbox.send", "whatsapp", "Send messages", "whatsapp.inbox.view"),
  action("whatsapp.inbox.assign", "whatsapp", "Assign inbox conversations", "whatsapp.inbox.view"),
  view("main.dashboard.view", "main", "Dashboard", "/"),
  view("main.ai.view", "insights", "Insights", "/ai"),
  action("main.ai.ask", "insights", "Ask AI", "main.ai.view"),
  action("main.ai.report", "insights", "Export business report", "main.ai.view"),

  // —— Settings (nav) ——
  view("settings.profile.view", "settings", "Profile", "/settings/profile"),
  view("settings.company.view", "settings", "My Company", "/settings/company"),
  action("settings.company.update", "settings", "Update company profile", "settings.company.view"),
  view("settings.usage.view", "settings", "Usage", "/settings/usage"),
  view("settings.email.view", "settings", "Email automation", "/settings/email"),
  view("settings.ai.view", "settings", "AI settings", "/settings/ai"),
  action("settings.ai.manage", "settings", "Manage AI settings", "settings.ai.view"),
  action("settings.ai.knowledge", "settings", "Manage AI knowledge", "settings.ai.view"),
  action("settings.email.send", "settings", "Send document emails", "settings.email.view"),
  action("settings.email.settings", "settings", "Manage email settings & templates", "settings.email.view"),
  view("email.inbox.view", "email", "Email inbox", "/email/inbox"),
  action("email.inbox.send", "email", "Send mailbox emails", "email.inbox.view"),
  action("email.inbox.manage", "email", "Manage mailboxes", "email.inbox.view"),
  view("settings.approvals.view", "settings", "Platform Approvals", "/settings/approvals"),
  action(
    "settings.approvals.submit",
    "settings",
    "Submit platform approval request",
    "settings.approvals.view",
  ),
  view("settings.users.view", "settings", "Users & Roles", "/maintain/users"),
  action("settings.users.invite", "settings", "Invite user", "settings.users.view"),
  action("settings.users.update", "settings", "Update user", "settings.users.view"),
  action(
    "settings.users.reset_password",
    "settings",
    "Reset user password",
    "settings.users.view",
  ),
  view("settings.access.view", "settings", "Access control", "/settings/access"),
  action("settings.access.manage", "settings", "Change teammate access", "settings.access.view"),
  view(
    "settings.financial_year.view",
    "settings",
    "Financial Year",
    "/settings/company?tab=accounting",
  ),
  action(
    "settings.financial_year.update",
    "settings",
    "Update financial year",
    "settings.financial_year.view",
  ),
  view("settings.documents.view", "settings", "Document rules", "/settings/company?tab=accounting"),
  action(
    "settings.documents.update",
    "settings",
    "Update document settings",
    "settings.documents.view",
  ),
  view("settings.print_formats.view", "settings", "Print Formats", "/maintain/print-formats"),
  action(
    "settings.print_formats.update",
    "settings",
    "Update print formats",
    "settings.print_formats.view",
  ),
  view("settings.language.view", "settings", "Language", "/settings/language"),
  view("settings.fbr.view", "settings", "FBR Integration", "/maintain/fbr-settings"),
  action("settings.fbr.update", "settings", "Update FBR settings", "settings.fbr.view"),

  // —— Maintain masters ——
  ...masterCud("customers", "maintain", "Clients", "/maintain/clients"),
  ...masterCud("vendors", "maintain", "Vendors", "/maintain/vendors"),
  ...masterCud("items", "maintain", "Items/Products", "/maintain/items"),
  action(
    "maintain.items.bulk_update",
    "maintain",
    "Items/Products — bulk update",
    "maintain.items.view",
  ),
  {
    key: pk("inventory.add.view"),
    groupId: "maintain",
    label: "Add/Edit Inventory",
    kind: "view",
    href: "/add-inventory",
    defaultEnabled: true,
  },
  {
    ...action(
      "inventory.add.create",
      "maintain",
      "Add/Edit Inventory — save to catalog",
      "inventory.add.view",
    ),
    defaultEnabled: true,
  },
  {
    ...action(
      "inventory.csv_import.view",
      "maintain",
      "Add/Edit Inventory — CSV import",
      "inventory.add.view",
    ),
    defaultEnabled: true,
  },
  ...masterCud("boms", "store", "Bill of Materials", "/maintain/boms"),
  ...masterCud(
    "asset_categories",
    "assets",
    "Asset Categories",
    "/maintain/asset-categories",
  ),

  // —— Purchases ——
  view("purchases.import.view", "purchases", "Import", "/purchases/import"),
  action("purchases.import.upload", "purchases", "Upload purchase PDF", "purchases.import.view"),
  action(
    "purchases.import.create",
    "purchases",
    "Create document from import",
    "purchases.import.view",
  ),
  ...documentPermissions(
    "purchase_order",
    "purchases",
    "Purchase Order",
    "/docs/purchase_order",
  ),
  ...documentPermissions(
    "goods_receipt",
    "purchases",
    "Goods Receipt (GRN)",
    "/docs/goods_receipt",
  ),
  ...documentPermissions(
    "purchase_invoice",
    "purchases",
    "Purchase Invoice",
    "/docs/purchase_invoice",
  ),
  ...documentPermissions(
    "purchase_return",
    "purchases",
    "Purchase Return",
    "/docs/purchase_return",
  ),
  ...documentPermissions(
    "purchase_invoice_nontax",
    "purchases",
    "Non-Tax Purchase Invoice",
    "/docs/purchase_invoice_nontax",
  ),
  ...documentPermissions(
    "purchase_return_nontax",
    "purchases",
    "Non-Tax Purchase Return",
    "/docs/purchase_return_nontax",
  ),
  ...documentPermissions(
    "import_purchase",
    "purchases",
    "Import Purchase Invoice",
    "/docs/import_purchase",
  ),

  // —— Sales ——
  view("sales.import.view", "sales", "Import", "/sales/import"),
  action("sales.import.upload", "sales", "Upload sales PDF", "sales.import.view"),
  action(
    "sales.import.create",
    "sales",
    "Create document from import",
    "sales.import.view",
  ),
  ...documentPermissions("sale_quotation", "sales", "Quotation", "/docs/sale_quotation"),
  ...documentPermissions("sale_order", "sales", "Sale Order", "/docs/sale_order"),
  ...documentPermissions(
    "delivery_challan",
    "sales",
    "Delivery Challan",
    "/docs/delivery_challan",
  ),
  ...documentPermissions("sale_invoice", "sales", "Sale Invoice", "/docs/sale_invoice"),
  action(
    "sales.sale_invoice.approve_fiscalize",
    "sales",
    "Sale Invoice — approve fiscalization",
    "sales.sale_invoice.view",
  ),
  ...documentPermissions(
    "sale_invoice_nontax",
    "sales",
    "Non-Tax Sale Invoice",
    "/docs/sale_invoice_nontax",
  ),
  ...documentPermissions("sale_return", "sales", "Sale Return", "/docs/sale_return"),

  {
    key: pk("sales.fbr_audit_trail.view"),
    groupId: "sales",
    label: "FBR audit trail",
    kind: "view",
    defaultEnabled: true,
  },
  // —— Receivables & Collections (standalone module, default on; superadmin can toggle off) ——
  { ...view("collections.view", "collections", "Collections module access", "/collections"), defaultEnabled: true },
  {
    ...view("collections.receivables.view", "collections", "Pending Cash List", "/collections/receivables"),
    defaultEnabled: true,
  },
  {
    ...action("collections.manage", "collections", "Pending Cash List — create & edit", "collections.receivables.view"),
    defaultEnabled: true,
  },
  { ...view("collections.quotations.view", "collections", "Quotations", "/collections/quotations"), defaultEnabled: true },
  {
    ...action("collections.delete", "collections", "Pending Cash List — delete", "collections.receivables.view"),
    defaultEnabled: true,
  },
  {
    ...action("collections.writeoff", "collections", "Write off / mark disputed", "collections.receivables.view"),
    defaultEnabled: true,
  },
  { ...view("collections.board.view", "collections", "Collection Board", "/collections/board"), defaultEnabled: true },
  view("collections.recurring.view", "collections", "Recurring Invoicing", "/collections/recurring"),
  action("collections.recurring.manage", "collections", "Recurring Invoicing — create & edit plans", "collections.recurring.view"),
  action("collections.recurring.generate", "collections", "Recurring Invoicing — generate & send invoices", "collections.recurring.view"),
  {
    ...view("collections.whatsapp.view", "collections", "WhatsApp Billing", "/collections/whatsapp"),
    defaultEnabled: true,
  },
  {
    ...action("collections.whatsapp.send", "collections", "WhatsApp Billing — send reminders", "collections.whatsapp.view"),
    defaultEnabled: true,
  },
  {
    ...action(
      "collections.whatsapp.automate",
      "collections",
      "WhatsApp Billing — manage automations",
      "collections.whatsapp.view",
    ),
    defaultEnabled: true,
  },
  {
    ...view("collections.email.view", "collections", "Email Billing", "/collections/email"),
    defaultEnabled: true,
  },
  {
    ...action("collections.email.send", "collections", "Email Billing — send reminders", "collections.email.view"),
    defaultEnabled: true,
  },
  {
    ...action("collections.email.automate", "collections", "Email Billing — manage automations", "collections.email.view"),
    defaultEnabled: true,
  },
  { ...view("collections.import.view", "collections", "Import", "/collections/import"), defaultEnabled: true },
  {
    ...action("collections.import.commit", "collections", "Import — commit batch", "collections.import.view"),
    defaultEnabled: true,
  },
  {
    ...view("collections.templates.view", "collections", "Invoice Templates", "/collections/templates"),
    defaultEnabled: true,
  },
  {
    ...action("collections.templates.manage", "collections", "Invoice Templates — manage", "collections.templates.view"),
    defaultEnabled: true,
  },
  {
    ...view("collections.invoices.view", "collections", "Invoices & Dispatch", "/collections/invoices"),
    defaultEnabled: true,
  },
  {
    ...action("collections.invoice.generate", "collections", "Generate PDF invoice", "collections.invoices.view"),
    defaultEnabled: true,
  },
  {
    ...action("collections.invoice.send", "collections", "Send via WhatsApp / Email", "collections.invoices.view"),
    defaultEnabled: true,
  },
  { ...view("collections.payments.view", "collections", "Payments", "/collections/payments"), defaultEnabled: true },
  {
    ...action("collections.payment.confirm", "collections", "Confirm payment", "collections.payments.view"),
    defaultEnabled: true,
  },
  {
    ...view("collections.bank_statement.view", "collections", "Bank Statement", "/collections/bank-statements"),
    defaultEnabled: true,
  },
  {
    ...action("collections.bank_statement.upload", "collections", "Bank Statement — upload", "collections.bank_statement.view"),
    defaultEnabled: true,
  },
  {
    ...action("collections.bank_statement.apply", "collections", "Bank Statement — approve & apply", "collections.bank_statement.view"),
    defaultEnabled: true,
  },
  action("collections.bank_statement.prepare", "collections", "Bank Statement — prepare / tag credits", "collections.bank_statement.view"),
  {
    ...action("collections.bank_statement.delete", "collections", "Bank Statement — delete", "collections.bank_statement.view"),
    defaultEnabled: true,
  },
  { ...view("collections.settings.view", "collections", "Settings", "/collections/settings"), defaultEnabled: true },
  {
    ...action("collections.settings.update", "collections", "Update Collections settings", "collections.settings.view"),
    defaultEnabled: true,
  },

  // —— Store ——
  ...documentPermissions(
    "purchase_requisition",
    "store",
    "Purchase Requisition",
    "/docs/purchase_requisition",
  ),
  ...documentPermissions(
    "inward_gate_pass",
    "store",
    "Inward Gate Pass",
    "/docs/inward_gate_pass",
  ),
  ...documentPermissions(
    "outward_gate_pass",
    "store",
    "Outward Gate Pass",
    "/docs/outward_gate_pass",
  ),
  ...documentPermissions(
    "production_order",
    "store",
    "Production Order",
    "/docs/production_order",
  ),
  ...documentPermissions("material_issue", "store", "Material Issue", "/docs/material_issue"),
  ...documentPermissions(
    "production_receipt",
    "store",
    "Production Receipt",
    "/docs/production_receipt",
  ),
  ...documentPermissions("stock_adjust", "store", "Add/Reduce Stock", "/docs/stock_adjust"),
  ...documentPermissions("stock_transfer", "store", "Stock Transfer", "/docs/stock_transfer"),

  // —— Opening balance (store group — hidden with unavailable store documents) ——
  ...documentPermissions(
    "opening_balance",
    "store",
    "Opening Balances",
    "/docs/opening_balance",
  ),

  // —— Cash ——
  view("cash.receipts.view", "cash", "Receipts (Cash / Bank)", "/cash/receipts"),
  action("cash.receipts.create", "cash", "Create receipt", "cash.receipts.view"),
  view("cash.payments.view", "cash", "Payments (Cash / Bank)", "/cash/payments"),
  action("cash.payments.create", "cash", "Create payment", "cash.payments.view"),

  // —— Journal ——
  view("journal.journal.view", "journal", "General Journal", "/journal"),
  action("journal.journal.create", "journal", "Create journal entry", "journal.journal.view"),
  view("journal.cash_book.view", "journal", "Cash Book", "/reports/cash-book"),

  // —— Salary / HR ——
  view("hr.staff.view", "salary", "Staff", "/hr/staff"),
  view("hr.advances.view", "salary", "Advance", "/hr/advances"),
  view("hr.overtime.view", "salary", "Overtime", "/hr/overtime"),
  view("hr.loans.view", "salary", "Loan", "/hr/loans"),
  view("hr.payroll.view", "salary", "Payroll Run", "/hr/payroll"),
  action("hr.payroll.run", "salary", "Run payroll", "hr.payroll.view"),
  view("hr.settlements.view", "salary", "Final Settlement", "/hr/settlements"),

  // —— Fixed assets ——
  view("assets.register.view", "assets", "Register", "/assets/register"),
  view("assets.depreciation.view", "assets", "Depreciation Run", "/assets/depreciation"),
  action("assets.depreciation.run", "assets", "Run depreciation", "assets.depreciation.view"),
  view("assets.disposal.view", "assets", "Disposal", "/assets/disposal"),

  // —— Reports ——
  view("reports.main.view", "reports", "Main", "/reports/main"),
  view("reports.purchase.view", "reports", "Purchase", "/reports/purchase"),
  view("reports.sale.view", "reports", "Sale", "/reports/sale"),
  view("reports.inventory.view", "reports", "Inventory", "/reports/inventory"),
  view("reports.financial.view", "reports", "Financial", "/reports/financial"),
  view("reports.ledger.view", "reports", "Ledger", "/reports/ledger"),
  view("reports.salary.view", "reports", "Salary", "/reports/salary"),
  view("reports.fixed_asset.view", "reports", "Fixed Asset", "/reports/fixed-asset"),
  view("reports.job.view", "reports", "Job", "/reports/job"),
  view("reports.production.view", "reports", "Production", "/reports/production"),
];

/** Company-wide switch for FBR submission audit trail downloads (copy, download, snapshot file). */
export const FBR_AUDIT_TRAIL_VIEW_KEY = pk("sales.fbr_audit_trail.view");

export const PERMISSION_CATALOG: readonly PermissionCatalogEntry[] = catalogParts;

const keySet = new Set<string>();
for (const entry of PERMISSION_CATALOG) {
  if (keySet.has(entry.key)) {
    throw new Error(`Duplicate permission key: ${entry.key}`);
  }
  keySet.add(entry.key);
}

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_CATALOG.map(
  (e) => e.key,
);

/** Sales, purchases, and settings are core company ERP — always on for admins/staff. */
export const CORE_MODULE_GROUP_IDS: readonly string[] = ["sales", "purchases", "settings"];

const coreModuleGroupSet = new Set(CORE_MODULE_GROUP_IDS);

/** Email keys granted to company admins by default and to staff only by assignment. */
export const EMAIL_ADMIN_ONLY_PERMISSION_KEY_PREFIXES: readonly string[] = ["settings.email.", "email.inbox."];

/** Every permission key in sales / purchases / settings (not gated by superadmin module toggles). */
export const CORE_MODULE_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_CATALOG.filter(
  (e) =>
    coreModuleGroupSet.has(e.groupId) &&
    !e.defaultEnabled &&
    e.key !== "settings.usage.view" &&
    e.key !== "settings.fbr.view" &&
    e.key !== "settings.fbr.update" &&
    // Email setup and send are admin-managed. Staff get them only by assignment.
    !EMAIL_ADMIN_ONLY_PERMISSION_KEY_PREFIXES.some((prefix) => String(e.key).startsWith(prefix)),
).map((e) => e.key);

/** Access control and fiscalization approval belong to admins. Staff get them only by assignment. */
export const ADMIN_MANAGED_PERMISSION_KEYS: readonly PermissionKey[] = [
  pk("settings.access.view"),
  pk("settings.access.manage"),
  pk("sales.sale_invoice.approve_fiscalize"),
];

const adminManagedKeySet = new Set<string>(ADMIN_MANAGED_PERMISSION_KEYS);

/** Core keys granted to staff without an explicit assignment row (excludes delete and FBR fiscalize). */
export const CORE_MODULE_STAFF_AUTO_KEYS: readonly PermissionKey[] =
  CORE_MODULE_PERMISSION_KEYS.filter(
    (key) =>
      !String(key).endsWith(".delete") &&
      !String(key).endsWith(".fiscalize") &&
      !adminManagedKeySet.has(key),
  );

/** Home dashboard and other baseline access for every company admin/staff account. */
export const COMPANY_BASELINE_PERMISSION_KEYS: readonly PermissionKey[] = [pk("main.dashboard.view")];

/** Keys that are on until a superadmin stores an explicit org policy (or staff assignment) row. */
export const DEFAULT_ENABLED_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_CATALOG.filter(
  (e) => e.defaultEnabled,
).map((e) => e.key);

/** Org policy UI + seed defaults when no row exists yet (core modules + flagged keys). */
export const DEFAULT_ORG_POLICY_ON_KEYS: readonly PermissionKey[] = [
  pk("collections.bank_statement.prepare"),
  pk("collections.recurring.view"),
  pk("collections.recurring.manage"),
  pk("collections.recurring.generate"),
  ...CORE_MODULE_PERMISSION_KEYS,
  pk("settings.usage.view"),
  pk("whatsapp.inbox.view"), pk("whatsapp.inbox.send"),
  // Admins get email setup, send and the inbox by default.
  pk("settings.email.view"), pk("settings.email.send"), pk("settings.email.settings"),
  pk("email.inbox.view"), pk("email.inbox.send"), pk("email.inbox.manage"),
  ...DEFAULT_ENABLED_PERMISSION_KEYS,
];

const permissionKeySet = new Set<string>(ALL_PERMISSION_KEYS as unknown as string[]);

export function isPermissionKey(value: string): value is PermissionKey {
  return permissionKeySet.has(value);
}

/** Every nav href must map to exactly one catalog view key. */
const navHrefViewKeys = new Map<string, PermissionKey>();
for (const entry of PERMISSION_CATALOG) {
  if (entry.kind === "view" && entry.href) {
    navHrefViewKeys.set(entry.href, entry.key);
  }
}
/** Parent groups reuse the receivables view key. There is no separate permission. */
const receivablesView = PERMISSION_CATALOG.find((entry) => entry.href === "/collections/receivables");
if (receivablesView) navHrefViewKeys.set("/collections/parents", receivablesView.key);
const inventoryView = PERMISSION_CATALOG.find((entry) => entry.href === "/add-inventory");
if (inventoryView) navHrefViewKeys.set("/add-inventory/view", inventoryView.key);
const clientsView = PERMISSION_CATALOG.find((entry) => entry.href === "/maintain/clients");
if (clientsView) navHrefViewKeys.set("/maintain/import", clientsView.key);

for (const group of NAV_GROUPS) {
  for (const item of group.items) {
    if (!navHrefViewKeys.has(item.href)) {
      throw new Error(`NAV_GROUPS href missing view permission: ${item.href}`);
    }
  }
}

for (const type of Object.keys(DOCUMENT_META)) {
  const prefix = DOC_GROUP[type];
  if (!prefix) {
    throw new Error(`DOCUMENT_META type missing DOC_GROUP: ${type}`);
  }
  const viewKey = `${prefix}.${type}.view`;
  if (!permissionKeySet.has(viewKey)) {
    throw new Error(`DOCUMENT_META type missing view permission: ${type}`);
  }
}

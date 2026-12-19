export const MASTER_FORMS: Record<
  string,
  { title: string; fields: { name: string; label: string; type?: string; inputMode?: "numeric" | "decimal" | "tel" }[] }
> = {
  customers: {
    title: "Clients",
    fields: [
      { name: "name", label: "Name" },
      { name: "nameUr", label: "Urdu name" },
      { name: "contactName", label: "Contact person" },
      { name: "ntn", label: "NTN", inputMode: "numeric" },
      { name: "cnic", label: "CNIC", inputMode: "numeric" },
      { name: "strn", label: "STRN", inputMode: "numeric" },
      { name: "registrationType", label: "Registration" },
      { name: "province", label: "Province" },
      { name: "phone", label: "Phone", inputMode: "tel" },
      { name: "address", label: "Address" },
    ],
  },
  vendors: {
    title: "Vendors",
    fields: [
      { name: "name", label: "Name" },
      { name: "nameUr", label: "Urdu name" },
      { name: "contactName", label: "Contact person" },
      { name: "ntn", label: "NTN", inputMode: "numeric" },
      { name: "cnic", label: "CNIC", inputMode: "numeric" },
      { name: "strn", label: "STRN", inputMode: "numeric" },
      { name: "registrationType", label: "Registration" },
      { name: "province", label: "Province" },
      { name: "phone", label: "Phone", inputMode: "tel" },
      { name: "address", label: "Address" },
    ],
  },
  items: {
    title: "Items/Products",
    fields: [
      { name: "sku", label: "SKU" },
      { name: "barcode", label: "Barcode" },
      { name: "name", label: "Name" },
      { name: "nameUr", label: "Urdu name" },
      { name: "hsCode", label: "HS Code", inputMode: "decimal" },
      { name: "uomId", label: "UoM ID" },
      { name: "taxRate", label: "Tax %", type: "number" },
      { name: "saleRate", label: "Sale rate", type: "number" },
      { name: "purchaseRate", label: "Purchase rate", type: "number" },
      { name: "reorderLevel", label: "Reorder level", type: "number" },
    ],
  },
  uoms: { title: "Units of Measure", fields: [{ name: "code", label: "Code" }, { name: "name", label: "Name" }] },
  locations: { title: "Inventory Locations", fields: [{ name: "name", label: "Name" }] },
  employees: {
    title: "Employees",
    fields: [
      { name: "name", label: "Name" },
      { name: "cnic", label: "CNIC", inputMode: "numeric" },
      { name: "phone", label: "Phone", inputMode: "tel" },
      { name: "role", label: "Role" },
      { name: "salary", label: "Salary", type: "number" },
      { name: "salaryPayDay", label: "Pay day (1-28)", type: "number" },
      { name: "joining", label: "Joining", type: "date" },
    ],
  },
  regions: { title: "Regions", fields: [{ name: "name", label: "Name" }] },
  jobs: { title: "Jobs/Projects", fields: [{ name: "name", label: "Name" }, { name: "status", label: "Status" }] },
  users: {
    title: "Users & Roles",
    fields: [
      { name: "name", label: "Name" },
      { name: "email", label: "Email", type: "email" },
      { name: "role", label: "Role (admin only — superadmin is platform-managed)" },
    ],
  },
  "charge-templates": {
    title: "Import Charge Templates",
    fields: [
      { name: "name", label: "Name" },
      { name: "rate", label: "Rate %", type: "number" },
    ],
  },
  "print-formats": {
    title: "Print Formats",
    fields: [
      { name: "name", label: "Name" },
      { name: "body", label: "Body" },
    ],
  },
  "asset-categories": {
    title: "Asset Categories",
    fields: [
      { name: "name", label: "Name" },
      { name: "lifeYears", label: "Life (years)", type: "number" },
    ],
  },
  boms: {
    title: "Bill of Materials",
    fields: [
      { name: "name", label: "Name" },
      { name: "itemId", label: "Finished item ID" },
    ],
  },
};

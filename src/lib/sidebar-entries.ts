import type { ElementType } from "react";
import {
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileInput,
  FileText,
  FileUp,
  FileX,
  Import,
  PackageCheck,
  Receipt,
  Truck,
  Undo2,
} from "lucide-react";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { NavGroupData } from "@/lib/nav-types";
import type { PermissionKey } from "@/lib/permissions/catalog";

export type NavEntry = {
  id: string;
  title: string;
  href: string;
  exactHref?: boolean;
  icon: ElementType;
  /** Title of the module the page lives in, empty for top-level links. */
  parent: string;
  parentId: string;
};

/** Every linkable page in the sidebar, in sidebar order. */
export function flattenNavEntries(groups: NavGroupData[]): NavEntry[] {
  const out: NavEntry[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      if (item.children?.length) {
        for (const child of item.children) {
          if (child.href) {
            out.push({
              id: child.id,
              title: child.title,
              href: child.href,
              exactHref: child.exactHref,
              icon: child.icon,
              parent: item.title,
              parentId: item.id,
            });
          }
        }
      } else if (item.href) {
        out.push({
          id: item.id,
          title: item.title,
          href: item.href,
          exactHref: item.exactHref,
          icon: item.icon,
          parent: "",
          parentId: "",
        });
      }
    }
  }
  return out;
}

export type QuickCreateDef = {
  id: string;
  /** The list page that must be visible to the user for this action to show. */
  gate: string;
  createPermission?: PermissionKey;
  href: string;
  icon: ElementType;
  labelKey: MessageKey;
  /** Primary actions show in the sidebar + popover; secondary ones expand inside Cmd+K. */
  primary?: boolean;
  keywords?: string[];
};

export const QUICK_CREATE: QuickCreateDef[] = [
  {
    id: "sale_invoice",
    gate: "/docs/sale_invoice",
    createPermission: "sales.sale_invoice.create" as PermissionKey,
    href: "/docs/sale_invoice/new",
    icon: Receipt,
    labelKey: "sidebar.newSaleInvoice",
    primary: true,
    keywords: ["si", "tax invoice", "fbr", "bill", "sales"],
  },
  {
    id: "purchase_invoice",
    gate: "/docs/purchase_invoice",
    createPermission: "purchases.purchase_invoice.create" as PermissionKey,
    href: "/docs/purchase_invoice/new",
    icon: FileInput,
    labelKey: "sidebar.newPurchaseInvoice",
    primary: true,
    keywords: ["pi", "vendor bill", "supplier", "purchase"],
  },
  {
    id: "sale_quotation",
    gate: "/docs/sale_quotation",
    createPermission: "sales.sale_quotation.create" as PermissionKey,
    href: "/docs/sale_quotation/new",
    icon: FileText,
    labelKey: "sidebar.newQuotation",
    primary: true,
    keywords: ["qt", "quote", "estimate"],
  },
  {
    id: "sale_order",
    gate: "/docs/sale_order",
    createPermission: "sales.sale_order.create" as PermissionKey,
    href: "/docs/sale_order/new",
    icon: ClipboardCheck,
    labelKey: "sidebar.newSaleOrder",
    primary: true,
    keywords: ["so", "order"],
  },
  {
    id: "purchase_order",
    gate: "/docs/purchase_order",
    createPermission: "purchases.purchase_order.create" as PermissionKey,
    href: "/docs/purchase_order/new",
    icon: ClipboardList,
    labelKey: "sidebar.newPurchaseOrder",
    primary: true,
    keywords: ["po", "order"],
  },
  {
    id: "delivery_challan",
    gate: "/docs/delivery_challan",
    createPermission: "sales.delivery_challan.create" as PermissionKey,
    href: "/docs/delivery_challan/new",
    icon: Truck,
    labelKey: "sidebar.newDeliveryChallan",
    primary: false,
    keywords: ["dc", "challan", "dispatch"],
  },
  {
    id: "goods_receipt",
    gate: "/docs/goods_receipt",
    createPermission: "purchases.goods_receipt.create" as PermissionKey,
    href: "/docs/goods_receipt/new",
    icon: PackageCheck,
    labelKey: "sidebar.newGoodsReceipt",
    primary: false,
    keywords: ["grn", "receiving", "stock in"],
  },
  {
    id: "sale_return",
    gate: "/docs/sale_return",
    createPermission: "sales.sale_return.create" as PermissionKey,
    href: "/docs/sale_return/new",
    icon: Undo2,
    labelKey: "sidebar.newSaleReturn",
    primary: false,
    keywords: ["sr", "credit note", "return"],
  },
  {
    id: "sale_invoice_nontax",
    gate: "/docs/sale_invoice_nontax",
    createPermission: "sales.sale_invoice_nontax.create" as PermissionKey,
    href: "/docs/sale_invoice_nontax/new",
    icon: FileX,
    labelKey: "sidebar.newNonTaxSaleInvoice",
    primary: false,
    keywords: ["non tax", "nontax", "cash invoice"],
  },
  {
    id: "add_inventory",
    gate: "/add-inventory",
    href: "/add-inventory",
    icon: Boxes,
    labelKey: "sidebar.addInventory",
    primary: false,
    keywords: ["stock", "inventory", "product", "item"],
  },
  {
    id: "sales_import",
    gate: "/sales/import",
    href: "/sales/import",
    icon: Import,
    labelKey: "sidebar.importSales",
    primary: false,
    keywords: ["csv", "excel", "bulk sales"],
  },
  {
    id: "purchases_import",
    gate: "/purchases/import",
    href: "/purchases/import",
    icon: FileUp,
    labelKey: "sidebar.importPurchases",
    primary: false,
    keywords: ["pdf", "csv", "import purchase", "scan bill"],
  },
];

export function availableQuickCreate(
  entries: NavEntry[],
  opts?: {
    includeSecondary?: boolean;
    permissionKeys?: readonly PermissionKey[];
    permissionBypass?: boolean;
  },
): QuickCreateDef[] {
  const hrefs = new Set(entries.map((entry) => entry.href));
  const includeSecondary = opts?.includeSecondary === true;
  const keySet = opts?.permissionKeys ? new Set(opts.permissionKeys) : null;
  const bypass = opts?.permissionBypass === true;
  return QUICK_CREATE.filter((def) => {
    if (!includeSecondary && !def.primary) return false;
    if (!hrefs.has(def.gate)) return false;
    if (def.createPermission && keySet && !bypass) {
      return keySet.has(def.createPermission);
    }
    return true;
  });
}

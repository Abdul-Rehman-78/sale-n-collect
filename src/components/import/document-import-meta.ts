import { FileText, PackageCheck, ReceiptText, ShoppingBag, Truck, type LucideIcon } from "lucide-react";
import type { DocumentImportType, ImportModule } from "@/lib/purchase-import/constants";

export type DocumentImportTabMeta = {
  id: DocumentImportType;
  label: string;
  icon: LucideIcon;
  title: string;
  singular: string;
  plural: string;
  listHref: string;
  ctaLabel: string;
};

export const SALES_IMPORT_TABS: readonly DocumentImportTabMeta[] = [
  {
    id: "sale_invoice",
    label: "Sale Invoice",
    icon: ReceiptText,
    title: "Import sale invoices",
    singular: "sale invoice",
    plural: "sale invoices",
    listHref: "/docs/sale_invoice",
    ctaLabel: "View in Sale Invoices",
  },
  {
    id: "sale_order",
    label: "Sale Order",
    icon: ShoppingBag,
    title: "Import sale orders",
    singular: "sale order",
    plural: "sale orders",
    listHref: "/docs/sale_order",
    ctaLabel: "View in Sale Orders",
  },
  {
    id: "delivery_challan",
    label: "Delivery Challan",
    icon: Truck,
    title: "Import delivery challans",
    singular: "delivery challan",
    plural: "delivery challans",
    listHref: "/docs/delivery_challan",
    ctaLabel: "View in Delivery Challans",
  },
  {
    id: "sale_quotation",
    label: "Quotation",
    icon: FileText,
    title: "Import quotations",
    singular: "quotation",
    plural: "quotations",
    listHref: "/docs/sale_quotation",
    ctaLabel: "View in Quotations",
  },
];

export const PURCHASE_IMPORT_TABS: readonly DocumentImportTabMeta[] = [
  {
    id: "purchase_invoice",
    label: "Purchase Invoice",
    icon: ReceiptText,
    title: "Import purchase invoices",
    singular: "purchase invoice",
    plural: "purchase invoices",
    listHref: "/docs/purchase_invoice",
    ctaLabel: "View in Purchase Invoices",
  },
  {
    id: "purchase_order",
    label: "Purchase Order",
    icon: ShoppingBag,
    title: "Import purchase orders",
    singular: "purchase order",
    plural: "purchase orders",
    listHref: "/docs/purchase_order",
    ctaLabel: "View in Purchase Orders",
  },
  {
    id: "goods_receipt",
    label: "Goods Receipt (GRN)",
    icon: PackageCheck,
    title: "Import goods receipts",
    singular: "goods receipt",
    plural: "goods receipts",
    listHref: "/docs/goods_receipt",
    ctaLabel: "View in Goods Receipts",
  },
];

export function documentImportTabs(module: ImportModule): readonly DocumentImportTabMeta[] {
  return module === "purchase" ? PURCHASE_IMPORT_TABS : SALES_IMPORT_TABS;
}

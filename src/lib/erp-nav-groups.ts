import type { ElementType } from "react";
import {
  ArrowLeftRight,
  BrainCircuit,
  BadgeCheck,
  Banknote,
  BarChart3,
  Barcode,
  BookOpen,
  Boxes,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileInput,
  FileText,
  FileSpreadsheet,
  FileX,
  Gauge,
  Globe,
  HandCoins,
  Hash,
  Inbox,
  Languages,
  Landmark,
  LayoutDashboard,
  ListChecks,
  ListTree,
  Mail,
  LogIn,
  LogOut,
  Package,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  Diff,
  Printer,
  Receipt,
  Repeat,
  RotateCcw,
  Ruler,
  Scale,
  Settings,
  ShieldCheck,
  Ship,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Undo2,
  UserCog,
  UserRound,
  Users,
  UsersRound,
  Wallet,
  Warehouse,
  Wrench,
  KeyRound,
} from "lucide-react";
import { NAV_GROUPS } from "@/lib/nav";
import type { NavGroupData, NavItemData } from "@/lib/nav-types";
import { WhatsAppMonoIcon } from "@/components/ui/whatsapp-mono-icon";

const GROUP_ICONS: Record<string, ElementType> = {
  settings: Settings,
  email: Mail,
  inventory: PackagePlus,
  maintain: Wrench,
  collections: Wallet,
  purchases: ShoppingCart,
  sales: ShoppingBag,
  store: Warehouse,
  journal: BookOpen,
  salary: Users,
  assets: Building2,
  reports: BarChart3,
};

const CHILD_ICONS: Record<string, ElementType> = {
  "/settings/profile": UserRound,
  "/settings/company": Building2,
  "/settings/usage": Gauge,
  "/settings/ai": BrainCircuit,
  "/settings/email": Mail,
  "/email/inbox": Inbox,
  "/settings/approvals": ShieldCheck,
  "/maintain/users": UserCog,
  "/settings/access": KeyRound,
  "/maintain/print-formats": Printer,
  "/settings/language": Languages,
  "/maintain/fbr-settings": ShieldCheck,
  "/maintain/clients": Users,
  "/maintain/vendors": Truck,
  "/add-inventory": Boxes,
  "/add-inventory/csv-import": FileSpreadsheet,
  "/maintain/import": FileSpreadsheet,
  "/maintain/items": Package,
  "/maintain/employees": UserRound,
  "/maintain/regions": Globe,
  "/maintain/jobs": Briefcase,
  "/docs/opening_balance": Scale,
  "/maintain/charge-templates": Ship,
  "/maintain/uoms": Ruler,
  "/maintain/barcode-labels": Barcode,
  "/purchases/import": FileSpreadsheet,
  "/sales/import": FileSpreadsheet,
  "/docs/purchase_order": ClipboardList,
  "/docs/goods_receipt": PackageCheck,
  "/docs/purchase_invoice": FileInput,
  "/docs/purchase_return": Undo2,
  "/docs/purchase_invoice_nontax": FileX,
  "/docs/purchase_return_nontax": RotateCcw,
  "/docs/import_purchase": Ship,
  "/docs/sale_quotation": FileText,
  "/docs/sale_order": ClipboardCheck,
  "/docs/delivery_challan": Truck,
  "/docs/sale_invoice": Receipt,
  "/docs/sale_invoice_nontax": FileX,
  "/docs/sale_return": Undo2,
  "/collections/receivables": Banknote,
  "/collections/quotations": FileText,
  "/collections/board": ListTree,
  "/collections/parents": UsersRound,
  "/collections/recurring": Repeat,
  "/collections/whatsapp": WhatsAppMonoIcon,
  "/collections/email": Mail,
  "/collections/import": FileSpreadsheet,
  "/collections/bank-statements": Landmark,
  "/collections/templates": FileText,
  "/docs/purchase_requisition": ClipboardList,
  "/docs/inward_gate_pass": LogIn,
  "/docs/outward_gate_pass": LogOut,
  "/maintain/boms": Boxes,
  "/docs/production_order": PackagePlus,
  "/docs/material_issue": PackageMinus,
  "/docs/production_receipt": PackageCheck,
  "/docs/stock_adjust": Diff,
  "/docs/stock_transfer": ArrowLeftRight,
  "/hr/staff": UserRound,
  "/hr/advances": HandCoins,
  "/hr/overtime": Clock,
  "/hr/loans": Banknote,
  "/hr/payroll": CalendarClock,
  "/hr/settlements": BadgeCheck,
};

/** Workflow order and sub-heading for the pages of long groups. Pages not listed keep their default place after these. */
const CHILD_LAYOUT: Record<string, Array<[href: string, subgroup?: string]>> = {
  sales: [
    ["/docs/sale_quotation"],
    ["/docs/sale_order"],
    ["/docs/delivery_challan"],
    ["/docs/sale_invoice"],
    ["/docs/sale_invoice_nontax"],
    ["/docs/sale_return"],
    ["/sales/import"],
  ],
  purchases: [
    ["/docs/purchase_order", "documents"],
    ["/docs/goods_receipt", "documents"],
    ["/docs/purchase_invoice", "documents"],
    ["/docs/purchase_return", "documents"],
    ["/docs/purchase_invoice_nontax", "nontax"],
    ["/docs/purchase_return_nontax", "nontax"],
    ["/docs/import_purchase", "nontax"],
    ["/purchases/import", "tools"],
  ],
  collections: [
    ["/collections/receivables", "track"],
    ["/collections/board", "track"],
    ["/collections/quotations", "track"],
    ["/collections/parents", "track"],
    ["/collections/recurring", "billing"],
    ["/collections/whatsapp", "billing"],
    ["/collections/email", "billing"],
    ["/collections/templates", "billing"],
    ["/collections/import", "data"],
    ["/collections/bank-statements", "data"],
  ],
  settings: [
    ["/settings/profile", "account"],
    ["/settings/language", "account"],
    ["/settings/company", "company"],
    ["/maintain/users", "company"],
    ["/settings/access", "company"],
    ["/maintain/print-formats", "company"],
    ["/settings/usage", "company"],
    ["/settings/ai", "connections"],
    ["/settings/email", "connections"],
    ["/settings/approvals", "connections"],
  ],
};

function childItem(href: string, label: string, subgroup?: string): NavItemData {
  return {
    id: href,
    title: label,
    href,
    icon: CHILD_ICONS[href] || Hash,
    ...(subgroup ? { subgroup } : {}),
  };
}

function groupChildren(group: (typeof NAV_GROUPS)[number]): NavItemData[] {
  const layout = CHILD_LAYOUT[group.id];
  const items = group.items.map((item, index) => ({ item, index }));
  if (!layout) return items.map(({ item }) => childItem(item.href, item.label));
  const rank = new Map(layout.map(([href], i) => [href, i]));
  const sub = new Map(layout.map(([href, s]) => [href, s]));
  return items
    .sort((a, b) => (rank.get(a.item.href) ?? 1000 + a.index) - (rank.get(b.item.href) ?? 1000 + b.index))
    .map(({ item }) => childItem(item.href, item.label, sub.get(item.href)));
}

/** Accordion modules shown under Operations, in this order. Anything else not in SETUP_GROUP_IDS follows. */
const OPERATIONS_ORDER = ["inventory", "sales", "purchases", "collections", "salary"];
const SETUP_GROUP_IDS = ["maintain", "settings"];

/** Sidebar IA: Overview, Inbox, Operations, Setup. Sections follow the workday, not the module count. */
export function getErpNavGroups(
  userRole?: string,
  whatsappInboxAvailable = false,
  fiscalizeApprovalsAvailable = false,
  fiscalizeApprovalPendingCount = 0,
): NavGroupData[] {
  const overview: NavItemData[] = [{ id: "/", title: "Dashboard", href: "/", icon: LayoutDashboard }];

  if (fiscalizeApprovalsAvailable) {
    overview.push({
      id: "/approvals/fiscalize",
      title: "Approvals",
      href: "/approvals/fiscalize",
      icon: ListChecks,
      badge: fiscalizeApprovalPendingCount || undefined,
    });
  }

  const inbox: NavItemData[] = [];
  if (whatsappInboxAvailable) inbox.push({ id: "/whatsapp/inbox", title: "WhatsApp Inbox", href: "/whatsapp/inbox", icon: WhatsAppMonoIcon });
  inbox.push({ id: "/email/inbox", title: "Email Inbox", href: "/email/inbox", icon: Mail });

  if (userRole === "superadmin") {
    overview.unshift({
      id: "/superadmin/companies",
      title: "Platform Console",
      href: "/superadmin/companies",
      icon: ShieldCheck,
    });
  }

  const modules = NAV_GROUPS
    // Main + insights catalog groups are flat top links above; skip accordion duplicates.
    .filter((group) => !["main", "insights", "whatsapp", "email"].includes(group.id))
    .map((group): NavItemData => ({
      id: group.id,
      title: group.label,
      icon: GROUP_ICONS[group.id] || Hash,
      children: groupChildren(group),
    }));

  const operationsRank = (id: string) => {
    const i = OPERATIONS_ORDER.indexOf(id);
    return i === -1 ? OPERATIONS_ORDER.length : i;
  };
  const operations = modules
    .filter((m) => !SETUP_GROUP_IDS.includes(m.id))
    .map((m, index) => ({ m, index }))
    .sort((a, b) => operationsRank(a.m.id) - operationsRank(b.m.id) || a.index - b.index)
    .map(({ m }) => m);
  const setup = SETUP_GROUP_IDS.map((id) => modules.find((m) => m.id === id)).filter((m): m is NavItemData => !!m);

  const sections: NavGroupData[] = [{ items: overview }];
  if (inbox.length) sections.push({ headingId: "inbox", items: inbox });
  if (operations.length) sections.push({ headingId: "operations", items: operations });
  if (setup.length) sections.push({ headingId: "setup", items: setup });
  return sections;
}

export function findOpenGroupId(pathname: string): string | null {
  for (const group of NAV_GROUPS) {
    if (group.id === "main" || group.id === "email") continue;
    if (group.items.some((item) => isPathMatch(pathname, item.href))) {
      return group.id;
    }
  }
  return null;
}

export function isPathMatch(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isNavItemHrefActive(pathname: string, href: string, exactHref?: boolean) {
  if (exactHref) return pathname === href;
  return isPathMatch(pathname, href);
}

export function findOpenNavParentId(pathname: string, navGroups: NavGroupData[]): string | null {
  for (const group of navGroups) {
    for (const item of group.items) {
      if (!item.children?.length) continue;
      const childActive = item.children.some(
        (child) => child.href && isNavItemHrefActive(pathname, child.href, child.exactHref)
      );
      if (childActive) return item.id;
    }
  }
  return null;
}

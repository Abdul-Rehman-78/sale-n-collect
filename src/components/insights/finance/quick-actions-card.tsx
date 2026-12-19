"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, ArrowRight, ArrowUpFromLine, Clock, FileText, MessageSquareText, Plus, ShoppingCart, Wallet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { cn } from "@/lib/utils";

type Action = {
  key: string;
  title: string;
  description: string;
  icon: LucideIcon;
  href?: string;
  onClick?: () => void;
  /** Ask opens a dialog, so it gets an aria hint. */
  dialog?: boolean;
};

type Props = {
  isSales: boolean;
  /** From the server: the user may create sale invoices. */
  canCreateSale: boolean;
  /** From the server: the user may generate reports (same gate as Generate report). */
  canGenerateReport: boolean;
  awaiting: number;
  failed: number;
  openPos: number;
  onAsk: () => void;
  onExport: () => void;
};

const ROW_LINK =
  "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-[background-color,box-shadow] duration-150 hover:bg-[color-mix(in_oklab,var(--color-ink)_5%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] cursor-pointer";

function buildActions(p: Props): Action[] {
  if (p.isSales) {
    const list: Action[] = [];
    if (p.canCreateSale) {
      list.push({ key: "new", title: "New sale invoice", description: "Draft, then post and send to FBR", icon: Plus, href: "/docs/sale_invoice/new" });
    }
    list.push({
      key: "awaiting",
      title: "Open FBR queue",
      description: `${p.awaiting} posted, not fiscalized yet`,
      icon: Clock,
      href: "/docs/sale_invoice?fbr=pending&status=posted",
    });
    list.push({
      key: "failed",
      title: "Open failed invoices",
      description: `${p.failed} rejected by FBR, needs a fix or retry`,
      icon: AlertCircle,
      href: "/docs/sale_invoice?fbr=failed&status=posted",
    });
    list.push({ key: "ask", title: "Ask your data", description: "Rule-based answers from this view", icon: MessageSquareText, onClick: p.onAsk, dialog: true });
    if (p.canGenerateReport) {
      list.push({ key: "export", title: "Export report", description: "PDF or Excel for the selected period", icon: ArrowUpFromLine, onClick: p.onExport, dialog: true });
    }
    return list;
  }
  const list: Action[] = [
    { key: "bills", title: "Purchase invoices", description: "Bills, net spend and payables", icon: FileText, href: "/docs/purchase_invoice" },
    { key: "pos", title: "Purchase orders", description: `${p.openPos} open without a GRN`, icon: ShoppingCart, href: "/docs/purchase_order" },
    { key: "payments", title: "Payments", description: "Cash and bank payments to vendors", icon: Wallet, href: "/cash/payments" },
    { key: "ask", title: "Ask your data", description: "Rule-based answers from this view", icon: MessageSquareText, onClick: p.onAsk, dialog: true },
  ];
  if (p.canGenerateReport) {
    list.push({ key: "export", title: "Export report", description: "PDF or Excel for the selected period", icon: ArrowUpFromLine, onClick: p.onExport, dialog: true });
  }
  return list;
}

/** Shortcuts that respect the same permissions as the rest of Insights and the ERP. */
export function QuickActionsCard(props: Props) {
  const actions = buildActions(props);

  return (
    <Card className="h-full rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-medium">Quick actions</CardTitle>
        <CardDescription className="text-xs leading-relaxed">Jump to the work behind these numbers.</CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="-mx-1">
          {actions.map((action) => {
            const Icon = action.icon;
            const body = (
              <>
                <ItemMedia className="size-9 rounded-xl bg-[color-mix(in_oklab,var(--color-forest)_12%,transparent)] text-[var(--color-forest)]">
                  <Icon className="size-4" strokeWidth={1.7} aria-hidden />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle className="text-sm">{action.title}</ItemTitle>
                  <ItemDescription>{action.description}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ArrowRight className="size-4 text-[var(--color-ink-3)]" aria-hidden />
                </ItemActions>
              </>
            );
            return (
              <Item key={action.key} className={cn("block p-0")}>
                {action.href ? (
                  <Link href={action.href} className={ROW_LINK}>
                    {body}
                  </Link>
                ) : (
                  <button type="button" onClick={action.onClick} className={ROW_LINK} aria-haspopup={action.dialog ? "dialog" : undefined}>
                    {body}
                  </button>
                )}
              </Item>
            );
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  );
}

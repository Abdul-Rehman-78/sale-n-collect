export const SALE_WORKSPACE_TYPES = ["sale_quotation", "sale_order", "delivery_challan"] as const;

export type SaleWorkspaceType = (typeof SALE_WORKSPACE_TYPES)[number];

export function isSaleWorkspaceType(type: string): type is SaleWorkspaceType {
  return (SALE_WORKSPACE_TYPES as readonly string[]).includes(type);
}

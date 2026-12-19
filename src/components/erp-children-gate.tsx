"use client";

import { usePathname } from "next/navigation";
import { AccessEmptyHome } from "@/components/access-empty-home";
import type { PermissionKey } from "@/lib/permissions/catalog";

export type ErpPermissionSnapshot = {
  keys: PermissionKey[];
  isSuperadminBypass: boolean;
};

function hasAnyView(snapshot: ErpPermissionSnapshot): boolean {
  if (snapshot.isSuperadminBypass) return true;
  return snapshot.keys.length > 0;
}

export function ErpChildrenGate({
  permissions,
  children,
}: {
  permissions: ErpPermissionSnapshot;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/";

  if (pathname === "/" && !hasAnyView(permissions)) {
    return <AccessEmptyHome />;
  }

  return <>{children}</>;
}

"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  isStaffModuleGroupEnabled,
  USER_ROW_MODULE_GROUPS,
  userRowModuleGroupAvailable,
} from "@/lib/permissions/staff-module-presets";
import { cn } from "@/lib/utils";

type Props = {
  userLabel: string;
  role: string;
  assignments: Record<string, boolean> | null;
  orgPolicies: Record<string, boolean>;
  disabled?: boolean;
  onToggle: (groupId: string, enabled: boolean) => void;
};

/**
 * Module access for one teammate, shown as a compact count in the row that opens a menu of
 * module toggles. Admins hold every module, so their menu is read-only.
 */
export function UserModulesMenu({
  userLabel,
  role,
  assignments,
  orgPolicies,
  disabled = false,
  onToggle,
}: Props) {
  const isAdmin = role === "admin";
  const readOnly = isAdmin || disabled;
  const resolved = assignments ?? {};

  const groups = USER_ROW_MODULE_GROUPS.filter((group) =>
    userRowModuleGroupAvailable(group.id, orgPolicies),
  );

  if (!groups.length) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  if (assignments === null && role === "staff") {
    return (
      <span
        role="status"
        aria-label="Loading module access"
        className="erp-ld-bone inline-flex h-8 w-28 rounded-[var(--radius-field)]"
      />
    );
  }

  const rows = groups.map((group) => ({
    id: group.id,
    label: group.label,
    checked: isAdmin ? true : isStaffModuleGroupEnabled(group.id, resolved, orgPolicies),
  }));
  const total = rows.length;
  const enabled = rows.filter((row) => row.checked).length;
  const summary = `${enabled} of ${total} modules enabled`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            aria-label={`Modules for ${userLabel}: ${summary}`}
            className="h-10 min-h-10 gap-2 whitespace-nowrap rounded-xl border-[var(--color-border-subtle)] px-3 font-normal"
          />
        }
      >
        <span
          className={cn(
            "inline-flex min-w-10 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
            "bg-[var(--color-lime)] text-foreground",
          )}
          aria-hidden
        >
          {enabled}/{total}
        </span>
        <span className="text-sm">Modules</span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64 max-w-[calc(100vw-2rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between gap-3">
            <span>Module access</span>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {isAdmin ? `All ${total} · admin` : summary}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {rows.map((row) => (
          <DropdownMenuCheckboxItem
            key={row.id}
            checked={row.checked}
            disabled={readOnly}
            closeOnClick={false}
            onCheckedChange={(next) => {
              if (readOnly) return;
              onToggle(row.id, next === true);
            }}
          >
            {row.label}
          </DropdownMenuCheckboxItem>
        ))}
        {isAdmin ? (
          <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">Admins always have every module.</p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

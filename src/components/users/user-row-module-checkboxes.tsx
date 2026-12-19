"use client";

import { Checkbox } from "@/components/ui/checkbox";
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
  layout?: "inline" | "wrap";
  onToggle: (groupId: string, enabled: boolean) => void;
};

export function UserRowModuleCheckboxes({
  userLabel,
  role,
  assignments,
  orgPolicies,
  disabled = false,
  layout = "inline",
  onToggle,
}: Props) {
  const isAdmin = role === "admin";
  const readOnly = isAdmin || disabled;
  const resolved = assignments ?? {};

  const visibleGroups = USER_ROW_MODULE_GROUPS.filter((g) =>
    userRowModuleGroupAvailable(g.id, orgPolicies),
  );

  if (!visibleGroups.length) {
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

  return (
    <div
      className={cn(
        "flex gap-3",
        layout === "wrap" ? "flex-wrap" : "flex-nowrap items-center",
      )}
      role="group"
      aria-label={`Modules for ${userLabel}`}
    >
      {visibleGroups.map((group) => {
        const checked = isAdmin
          ? true
          : isStaffModuleGroupEnabled(group.id, resolved, orgPolicies);
        const id = `user-module-${userLabel}-${group.id}`.replace(/\s+/g, "-");

        return (
          <label
            key={group.id}
            htmlFor={id}
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-xs font-medium text-foreground",
              readOnly && "cursor-default opacity-80",
            )}
          >
            <Checkbox
              id={id}
              checked={checked}
              disabled={readOnly}
              onCheckedChange={(next) => {
                if (readOnly) return;
                onToggle(group.id, next === true);
              }}
              className="size-4"
            />
            <span className="hidden lg:inline">{group.label}</span>
            <span className="lg:hidden">{group.shortLabel}</span>
          </label>
        );
      })}
    </div>
  );
}

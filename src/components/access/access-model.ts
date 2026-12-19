import { PERMISSION_CATALOG, type PermissionCatalogEntry } from "@/lib/permissions/catalog";
import { allModuleIds, moduleLabel, orderedModuleIds } from "@/lib/team-modules";
import { accessActionLabel, accessFeaturesForModule, type AccessFeature } from "@/lib/permissions/user-access";

/** Pure model behind the Access control matrix, shared by the company page and the superadmin tab. */

export type AccessMap = Record<string, boolean>;
export type Tier = 0 | 1 | 2;

export const TIERS: { label: string; chip: string }[] = [
  { label: "Everyday", chip: "bg-[#EAF3DB] text-[#27442A] dark:bg-[#27442A]/50 dark:text-[#D9F0A0]" },
  { label: "Workflow", chip: "bg-[#ECE9FB] text-[#3B3190] dark:bg-[#3B3190]/40 dark:text-[#CFC8FB]" },
  { label: "Sensitive", chip: "bg-[#FBEBD6] text-[#7A4207] dark:bg-[#7A4207]/40 dark:text-[#F7CF9E]" },
];

export type StandardColumn = { id: string; match: string; label: string; title?: string; tier: Tier };

/** Column for the actions that every document module shares; anything else shows as an extra chip. */
export const STANDARD_COLUMNS: StandardColumn[] = [
  { id: "create", match: "create", label: "Create", tier: 0 },
  { id: "update", match: "update", label: "Update", tier: 0 },
  { id: "print", match: "print", label: "Print", tier: 0 },
  { id: "export", match: "export", label: "Export", tier: 0 },
  { id: "post", match: "post", label: "Post", tier: 1 },
  { id: "convert", match: "convert", label: "Convert", tier: 1 },
  { id: "cancel", match: "cancel", label: "Cancel", tier: 2 },
  { id: "delete", match: "delete", label: "Delete", tier: 2 },
  { id: "fiscalize", match: "fiscalize", label: "Fiscalize", tier: 2 },
  { id: "approve", match: "approve fiscalization", label: "Approve", title: "Approve fiscalization", tier: 2 },
];

const SENSITIVE_RE =
  /^(delete|cancel|fiscalize|approve|write off|reset user password|change teammate access|run depreciation|manage mailboxes|commit batch)/i;
const WORKFLOW_RE = /^(post|convert|send|prepare|run payroll|confirm payment|generate|assign|submit)/i;

export function tierOfEntry(entry: PermissionCatalogEntry): Tier {
  const label = accessActionLabel(entry);
  if (SENSITIVE_RE.test(label)) return 2;
  if (WORKFLOW_RE.test(label)) return 1;
  return 0;
}

export type Row = {
  feature: AccessFeature;
  actions: PermissionCatalogEntry[];
  byColumn: Record<string, PermissionCatalogEntry>;
  extras: PermissionCatalogEntry[];
};

export type ModuleModel = {
  id: string;
  label: string;
  rows: Row[];
  columns: StandardColumn[];
  entries: PermissionCatalogEntry[];
};

/** Modules that have at least one feature `isAllowed` accepts, in display order. */
function visibleModules(isAllowed: (key: string) => boolean): string[] {
  const available = allModuleIds().filter((id) =>
    PERMISSION_CATALOG.some((entry) => entry.groupId === id && isAllowed(entry.key)),
  );
  return orderedModuleIds(available);
}

/**
 * Builds the matrix model. `isAllowed` hides features entirely (the company page hides what the
 * plan does not include). The superadmin per-admin view passes nothing and greys them instead.
 */
export function buildModules(isAllowed: (key: string) => boolean = () => true): ModuleModel[] {
  return visibleModules(isAllowed)
    .map((id) => {
      const features = accessFeaturesForModule(id).filter((f) => isAllowed(f.view.key));
      const rows: Row[] = features.map((feature) => {
        const actions = feature.actions.filter((a) => isAllowed(a.key));
        const byColumn: Record<string, PermissionCatalogEntry> = {};
        const extras: PermissionCatalogEntry[] = [];
        for (const action of actions) {
          const label = accessActionLabel(action).toLowerCase();
          const col = STANDARD_COLUMNS.find((c) => c.match === label);
          if (col && !byColumn[col.id]) byColumn[col.id] = action;
          else extras.push(action);
        }
        return { feature, actions, byColumn, extras };
      });
      const columns = STANDARD_COLUMNS.filter((c) => rows.some((r) => r.byColumn[c.id]));
      const entries = rows.flatMap((r) => [r.feature.view, ...r.actions]);
      return { id, label: moduleLabel(id), rows, columns, entries };
    })
    .filter((m) => m.rows.length > 0);
}

export function rowMatches(row: Row, moduleName: string, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  return (
    moduleName.toLowerCase().includes(needle) ||
    [row.feature.view, ...row.actions].some(
      (entry) => entry.label.toLowerCase().includes(needle) || accessActionLabel(entry).toLowerCase().includes(needle),
    )
  );
}

export const PRESETS = [
  { id: "none", label: "No access" },
  { id: "view", label: "View only" },
  { id: "operator", label: "Operator" },
  { id: "manager", label: "Manager" },
  { id: "initiator", label: "Initiator" },
  { id: "post-review", label: "Post/Review" },
  { id: "finance", label: "Finance" },
] as const;
export type PresetId = (typeof PRESETS)[number]["id"];

const WORKFLOW_BASE = ["main.dashboard.view", "settings.profile.view"];
const INVOICE_READ = ["sales.sale_invoice.view", "sales.sale_invoice.print", "sales.sale_invoice.export"];
const INVOICE_LOOKUPS = ["maintain.customers.view", "maintain.items.view"];
const WORKFLOW_PRESET_KEYS: Record<string, ReadonlySet<string>> = {
  initiator: new Set([
    ...WORKFLOW_BASE, ...INVOICE_READ, ...INVOICE_LOOKUPS,
    "sales.sale_invoice.create", "sales.sale_invoice.update", "sales.sale_invoice.post",
    "maintain.customers.create", "maintain.items.create",
    "collections.bank_statement.view", "collections.bank_statement.upload",
    "collections.bank_statement.prepare", "collections.receivables.view",
  ]),
  "post-review": new Set([
    ...WORKFLOW_BASE, ...INVOICE_READ, ...INVOICE_LOOKUPS,
    "sales.sale_invoice.update", "sales.sale_invoice.post",
    "sales.sale_invoice.fiscalize", "sales.sale_invoice.approve_fiscalize",
  ]),
  finance: new Set([
    ...WORKFLOW_BASE, ...INVOICE_READ,
    "collections.view", "collections.receivables.view", "collections.payments.view",
    "collections.payment.confirm", "collections.bank_statement.view",
    "collections.bank_statement.prepare", "collections.bank_statement.apply",
  ]),
};

export function presetValue(preset: PresetId, entry: PermissionCatalogEntry): boolean {
  if (preset === "none") return false;
  if (WORKFLOW_PRESET_KEYS[preset]) return WORKFLOW_PRESET_KEYS[preset].has(entry.key);
  if (preset === "manager") return true;
  if (entry.kind === "view") return true;
  if (preset === "view") return false;
  const tier = tierOfEntry(entry);
  return tier === 0;
}

/** Counts that drive the stat cards, over the entries `isLocked` does not exclude. */
export function accessStats(
  map: AccessMap | undefined,
  modules: ModuleModel[],
  isLocked: (key: string) => boolean = () => false,
) {
  if (!map) return { on: 0, sens: 0, mods: 0, total: 0, sensTotal: 0, modTotal: 0 };
  let on = 0;
  let sens = 0;
  let total = 0;
  let sensTotal = 0;
  let mods = 0;
  let modTotal = 0;
  for (const m of modules) {
    const open = m.entries.filter((e) => !isLocked(e.key));
    if (!open.length) continue;
    modTotal += 1;
    if (open.some((e) => e.kind === "view" && map[e.key])) mods += 1;
    for (const e of open) {
      total += 1;
      const isSens = e.kind === "action" && tierOfEntry(e) === 2;
      if (isSens) sensTotal += 1;
      if (map[e.key]) {
        on += 1;
        if (isSens) sens += 1;
      }
    }
  }
  return { on, sens, mods, total, sensTotal, modTotal };
}

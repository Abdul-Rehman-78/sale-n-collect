import {
  FBR_DI_SCENARIO_CATALOG,
  FBR_SCENARIO_ERROR_HINTS,
  FBR_SCENARIOS,
  PRAL_PORTAL_ASSIGNED_SCENARIOS,
  type FbrScenarioId,
  type ScenarioFixture,
} from "@/lib/fbr-scenarios";

export type ScenarioFilterTab = "all" | "selected";

export function sortScenarioIds(ids: readonly string[]): string[] {
  const unique = [...new Set(ids)];
  return unique.sort(
    (a, b) =>
      FBR_DI_SCENARIO_CATALOG.findIndex((row) => row.id === a) -
      FBR_DI_SCENARIO_CATALOG.findIndex((row) => row.id === b),
  );
}

export function sameScenarioSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((id) => setB.has(id));
}

export function filterSandboxScenarios(
  query: string,
  tab: ScenarioFilterTab,
  draftSet: ReadonlySet<string>,
): ScenarioFixture[] {
  const q = query.trim().toLowerCase();
  return FBR_SCENARIOS.filter((fixture) => {
    if (tab === "selected" && !draftSet.has(fixture.id)) return false;
    if (!q) return true;
    const guide = FBR_DI_SCENARIO_CATALOG.find((row) => row.id === fixture.id);
    const hint = FBR_SCENARIO_ERROR_HINTS[fixture.id as FbrScenarioId] ?? "";
    const buyer = fixture.buyerRegistration === "Unregistered" ? "unregistered buyer" : "registered buyer";
    const retailer = guide?.retailerOnly || fixture.retailerOnly ? "retailer only" : "";
    const haystack = `${fixture.id} ${guide?.description ?? fixture.description} ${guide?.saleType ?? fixture.saleType} ${buyer} ${retailer} ${hint}`.toLowerCase();
    return haystack.includes(q);
  });
}

export function summarizeScenarioDraft(
  draft: readonly string[],
  initial: readonly string[],
): {
  isPortalDefault: boolean;
  isAllSelected: boolean;
  addedCount: number;
  removedCount: number;
  changesSummary: string;
  statusTone: "idle" | "ok" | "part" | "bad";
  statusText: string;
  pct: number;
} {
  const draftSet = new Set(draft);
  const initialSet = new Set(initial);

  const isPortalDefault = sameScenarioSet(draft, PRAL_PORTAL_ASSIGNED_SCENARIOS);
  const isAllSelected = draft.length === FBR_SCENARIOS.length;
  const addedCount = draft.filter((id) => !initialSet.has(id)).length;
  const removedCount = [...initialSet].filter((id) => !draftSet.has(id)).length;
  const retailerSelectedCount = draft.filter((id) => {
    const guide = FBR_DI_SCENARIO_CATALOG.find((row) => row.id === id);
    const fixture = FBR_SCENARIOS.find((row) => row.id === id);
    return Boolean(guide?.retailerOnly || fixture?.retailerOnly);
  }).length;

  let statusTone: "idle" | "ok" | "part" | "bad" = "ok";
  let statusText = "Custom selection ready for sandbox invoices.";
  if (draft.length === 0) {
    statusTone = "bad";
    statusText = "Select at least one scenario before applying.";
  } else if (isPortalDefault) {
    statusTone = "ok";
    statusText = `Matches PRAL portal defaults (${PRAL_PORTAL_ASSIGNED_SCENARIOS.length} scenarios).`;
  } else if (isAllSelected) {
    statusTone = "ok";
    statusText = `All ${FBR_SCENARIOS.length} FBR DI sandbox scenarios assigned.`;
  } else if (retailerSelectedCount > 0) {
    statusTone = "part";
    statusText = `Includes ${retailerSelectedCount} retailer-only scenario${retailerSelectedCount === 1 ? "" : "s"} (Guide §3).`;
  }

  const changesSummary =
    addedCount === 0 && removedCount === 0
      ? "No changes"
      : [addedCount > 0 ? `+${addedCount} added` : null, removedCount > 0 ? `−${removedCount} removed` : null]
          .filter(Boolean)
          .join(" · ");

  const pct = FBR_SCENARIOS.length > 0 ? (draft.length / FBR_SCENARIOS.length) * 100 : 0;

  return {
    isPortalDefault,
    isAllSelected,
    addedCount,
    removedCount,
    changesSummary,
    statusTone,
    statusText,
    pct,
  };
}

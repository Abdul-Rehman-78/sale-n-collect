import { getScenarioFixture } from "@/lib/fbr-scenarios";

/** PRAL DI v1.12 — common UOM string in sandbox samples and reference API. */
export const FBR_UOM_NUMBERS_PIECES_UNITS = "Numbers, pieces, units";

const STEEL_SCENARIO_IDS = new Set(["SN003", "SN004", "SN011"]);

/** Default `uoM` for a sandbox scenario (DI_Scenarios_Sandbox_Testing.md + steel MT). Client-safe. */
export function scenarioFbrUomDescription(scenarioId: string): string {
  const fixture = getScenarioFixture(scenarioId);
  if (fixture?.uomDescription?.trim()) return fixture.uomDescription.trim();
  if (STEEL_SCENARIO_IDS.has(scenarioId.trim())) return "MT";
  return FBR_UOM_NUMBERS_PIECES_UNITS;
}

/**
 * Quota policy form logic for the superadmin Limits editor. PURE: no I/O.
 *
 * The form sends only the fields the operator changed. Saving an unrelated field
 * must never touch a scheduled timezone change, so timezone is sent only when it
 * differs from the confirmed zone, and cancelPendingTimezone is never built here.
 */

import {
  applyProviderReserve,
  isLimitMode,
  isPoolMode,
  isQuotaMode,
  isValidTimezone,
  sumLimits,
  type EmailQuotaPolicyPatch,
  type LimitMode,
  type PoolMode,
  type QuotaMode,
} from "@/lib/email-center/quota/policy";
import { DEFAULT_QUOTA_TIMEZONE } from "@/lib/email-center/quota/constants";

/** Largest provider reserve the Limits form accepts (the policy engine allows up to 100). */
export const QUOTA_FORM_RESERVE_MAX = 90;

/** Serializable policy as the Limits screen receives it (dates as ISO strings). */
export type QuotaPolicyView = {
  mode: QuotaMode;
  /** Confirmed timezone that day buckets use right now. */
  timezone: string;
  pendingTimezone: string | null;
  pendingTimezoneEffectiveAt: string | null;
  manualLimitMode: LimitMode;
  manualLimitValue: number | null;
  automationLimitMode: LimitMode;
  automationLimitValue: number | null;
  pooledLimitMode: LimitMode;
  pooledLimitValue: number | null;
  poolMode: PoolMode;
  providerReservePercent: number;
  /** True when the policy has been confirmed (enforce requires it). */
  confirmed: boolean;
};

/** Editable fields only. */
export type QuotaFormState = {
  mode: QuotaMode;
  timezone: string;
  manualLimitMode: LimitMode;
  manualLimitValue: number | null;
  automationLimitMode: LimitMode;
  automationLimitValue: number | null;
  pooledLimitMode: LimitMode;
  pooledLimitValue: number | null;
  poolMode: PoolMode;
  providerReservePercent: number;
};

export type QuotaFormError =
  | "timezone_invalid"
  | "custom_limit_invalid"
  | "reserve_out_of_range";

export type QuotaPatchPlan = {
  /** Only the changed fields. Includes confirm: true when entering enforce. */
  patch: EmailQuotaPolicyPatch;
  hasChanges: boolean;
  /** True when this save moves the policy into enforce (or confirms an unconfirmed enforce). */
  enteringEnforce: boolean;
  /** True when the pool mode changes (split <-> merged). */
  poolChanged: boolean;
};

/**
 * Merged mode edits one pool limit, so the editor shows one choice: plan default
 * (the sum of both lane defaults less reserve), custom (one whole number) or unlimited.
 */
export type MergedLimitChoice = "plan_default" | "custom" | "unlimited";

export function mergedLimitChoiceFor(form: Pick<QuotaFormState, "pooledLimitMode">): MergedLimitChoice {
  if (form.pooledLimitMode === "inherit") return "plan_default";
  if (form.pooledLimitMode === "unlimited") return "unlimited";
  return "custom";
}

/** Pool limit that plan default gives for the platform defaults. Null when a platform default is unlimited. */
function inheritedPoolLimit(
  platformDefaults: { manual: number | null; automation: number | null },
  reservePercent: number,
): number | null {
  return sumLimits(
    previewLaneLimit("inherit", null, platformDefaults.manual, reservePercent),
    previewLaneLimit("inherit", null, platformDefaults.automation, reservePercent),
  );
}

/**
 * Applies a merged-limit choice to the pool. Custom keeps the current pool number when it
 * has one, and otherwise starts from the plan-default pool (or 50 when that is unlimited).
 */
export function applyMergedLimitChoice(
  form: QuotaFormState,
  choice: MergedLimitChoice,
  platformDefaults: { manual: number | null; automation: number | null },
): QuotaFormState {
  if (choice === "plan_default") {
    return { ...form, pooledLimitMode: "inherit", pooledLimitValue: null };
  }
  if (choice === "unlimited") {
    return { ...form, pooledLimitMode: "unlimited", pooledLimitValue: null };
  }
  return {
    ...form,
    pooledLimitMode: "custom",
    pooledLimitValue:
      form.pooledLimitMode === "custom" && isWholeLimit(form.pooledLimitValue)
        ? form.pooledLimitValue
        : (inheritedPoolLimit(platformDefaults, form.providerReservePercent) ?? 50),
  };
}

/**
 * Switches the pool structure in the draft. Moving from a split policy to merged seeds the
 * pool with today's combined cap (the two lane limits added together), so the number does
 * not change when the structure does. A stored merged pool, or a pool the operator already
 * edited in this draft, is kept. Lane limits are never changed here.
 */
export function switchPoolMode(
  draft: QuotaFormState,
  loaded: QuotaPolicyView,
  nextMode: PoolMode,
  platformDefaults: { manual: number | null; automation: number | null },
): QuotaFormState {
  if (nextMode !== "merged") return { ...draft, poolMode: nextMode };
  const poolUntouched =
    draft.pooledLimitMode === loaded.pooledLimitMode && draft.pooledLimitValue === loaded.pooledLimitValue;
  if (loaded.poolMode !== "split" || !poolUntouched) return { ...draft, poolMode: nextMode };
  const reserve = draft.providerReservePercent;
  const laneInvalid =
    (draft.manualLimitMode === "custom" && !isWholeLimit(draft.manualLimitValue)) ||
    (draft.automationLimitMode === "custom" && !isWholeLimit(draft.automationLimitValue));
  if (laneInvalid) return { ...draft, poolMode: nextMode };
  const combined = sumLimits(
    previewLaneLimit(draft.manualLimitMode, draft.manualLimitValue, platformDefaults.manual, reserve),
    previewLaneLimit(draft.automationLimitMode, draft.automationLimitValue, platformDefaults.automation, reserve),
  );
  if (combined === null) return { ...draft, poolMode: nextMode, pooledLimitMode: "unlimited", pooledLimitValue: null };
  if (combined === inheritedPoolLimit(platformDefaults, reserve)) {
    return { ...draft, poolMode: nextMode, pooledLimitMode: "inherit", pooledLimitValue: null };
  }
  return { ...draft, poolMode: nextMode, pooledLimitMode: "custom", pooledLimitValue: combined };
}

export function formFromPolicy(view: QuotaPolicyView): QuotaFormState {
  return {
    mode: view.mode,
    timezone: view.timezone,
    manualLimitMode: view.manualLimitMode,
    manualLimitValue: view.manualLimitMode === "custom" ? view.manualLimitValue : null,
    automationLimitMode: view.automationLimitMode,
    automationLimitValue: view.automationLimitMode === "custom" ? view.automationLimitValue : null,
    pooledLimitMode: view.pooledLimitMode,
    pooledLimitValue: view.pooledLimitMode === "custom" ? view.pooledLimitValue : null,
    poolMode: view.poolMode,
    providerReservePercent: view.providerReservePercent,
  };
}

/** True for a usable IANA zone name (trimmed, non-empty, known to the runtime). */
export function isValidOrgTimezone(value: string): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && isValidTimezone(trimmed);
}

/** Zone names for the datalist. Falls back to the default zone when the runtime lacks the list. */
export function timezoneSuggestions(): string[] {
  const supported = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return supported.length > 0 ? [...supported] : [DEFAULT_QUOTA_TIMEZONE];
}

function limitValueFor(mode: LimitMode, value: number | null): number | null {
  return mode === "custom" ? value : null;
}

function isWholeLimit(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

/** Validation for the editor. Empty array means the form can be submitted. */
export function validateQuotaForm(form: QuotaFormState): QuotaFormError[] {
  const errors: QuotaFormError[] = [];
  if (!isValidOrgTimezone(form.timezone)) errors.push("timezone_invalid");
  // Only the fields the editor shows for the pool structure are validated.
  const customInvalid =
    form.poolMode === "merged"
      ? form.pooledLimitMode === "custom" && !isWholeLimit(form.pooledLimitValue)
      : (form.manualLimitMode === "custom" && !isWholeLimit(form.manualLimitValue)) ||
        (form.automationLimitMode === "custom" && !isWholeLimit(form.automationLimitValue));
  if (customInvalid) errors.push("custom_limit_invalid");
  const reserve = form.providerReservePercent;
  if (!Number.isInteger(reserve) || reserve < 0 || reserve > QUOTA_FORM_RESERVE_MAX) {
    errors.push("reserve_out_of_range");
  }
  return errors;
}

/**
 * Builds the save request from the loaded policy and the operator's draft.
 *
 * - mode: sent when changed. Entering enforce (from off or observe, or enforce
 *   that was never confirmed) sends mode enforce with confirm true. The UI asks
 *   "Enable enforce mode?" before saving when enteringEnforce is true.
 * - timezone: sent only when it differs from the confirmed zone. An unchanged
 *   zone never cancels a pending change.
 * - limits: a lane is sent (mode and value together) when its mode or value changed.
 * - pool and reserve: sent when changed. poolChanged asks for the "Apply today?" confirmation.
 */
export function buildQuotaPatch(loaded: QuotaPolicyView, draft: QuotaFormState): QuotaPatchPlan {
  const patch: EmailQuotaPolicyPatch = {};

  const enteringEnforce = draft.mode === "enforce" && (loaded.mode !== "enforce" || !loaded.confirmed);
  if (enteringEnforce) {
    patch.mode = "enforce";
    patch.confirm = true;
  } else if (draft.mode !== loaded.mode) {
    patch.mode = draft.mode;
  }

  const timezone = draft.timezone.trim();
  if (timezone !== loaded.timezone) patch.timezone = timezone;

  const manualValue = limitValueFor(draft.manualLimitMode, draft.manualLimitValue);
  if (
    draft.manualLimitMode !== loaded.manualLimitMode ||
    manualValue !== limitValueFor(loaded.manualLimitMode, loaded.manualLimitValue)
  ) {
    patch.manualLimitMode = draft.manualLimitMode;
    patch.manualLimitValue = manualValue;
  }

  const automationValue = limitValueFor(draft.automationLimitMode, draft.automationLimitValue);
  if (
    draft.automationLimitMode !== loaded.automationLimitMode ||
    automationValue !== limitValueFor(loaded.automationLimitMode, loaded.automationLimitValue)
  ) {
    patch.automationLimitMode = draft.automationLimitMode;
    patch.automationLimitValue = automationValue;
  }

  const pooledValue = limitValueFor(draft.pooledLimitMode, draft.pooledLimitValue);
  if (
    draft.pooledLimitMode !== loaded.pooledLimitMode ||
    pooledValue !== limitValueFor(loaded.pooledLimitMode, loaded.pooledLimitValue)
  ) {
    patch.pooledLimitMode = draft.pooledLimitMode;
    patch.pooledLimitValue = pooledValue;
  }

  const poolChanged = draft.poolMode !== loaded.poolMode;
  if (poolChanged) patch.poolMode = draft.poolMode;

  if (draft.providerReservePercent !== loaded.providerReservePercent) {
    patch.providerReservePercent = draft.providerReservePercent;
  }

  return {
    patch,
    hasChanges: Object.keys(patch).length > 0,
    enteringEnforce,
    poolChanged,
  };
}

/** True when the draft differs from the loaded policy in a way a save would send. */
export function isQuotaFormDirty(loaded: QuotaPolicyView, draft: QuotaFormState): boolean {
  return buildQuotaPatch(loaded, draft).hasChanges;
}

/**
 * One lane's effective daily limit as the editor previews it. Matches the policy
 * engine: custom uses the typed number, unlimited is null, and inherit applies the
 * provider reserve to the platform default. A null platform default is unlimited.
 */
export function previewLaneLimit(
  mode: LimitMode,
  value: number | null,
  platformDefault: number | null,
  reservePercent: number,
): number | null {
  if (mode === "unlimited") return null;
  if (mode === "custom") return isWholeLimit(value) ? value : null;
  if (platformDefault === null) return null;
  return applyProviderReserve(platformDefault, reservePercent);
}

/**
 * The merged pool limit as the editor previews it. Matches resolvePooledLimit in policy.ts:
 * custom uses the typed number, unlimited is null, and inherit is both lane defaults less reserve, summed.
 */
export function previewPooledLimit(
  mode: LimitMode,
  value: number | null,
  platformDefaults: { manual: number | null; automation: number | null },
  reservePercent: number,
): number | null {
  if (mode === "unlimited") return null;
  if (mode === "custom") return isWholeLimit(value) ? value : null;
  return inheritedPoolLimit(platformDefaults, reservePercent);
}

export type MergedLimitPreview = {
  /** Merged daily limit after the change. Null means unlimited. */
  newLimit: number | null;
  /** Headroom left today after the change. Null when unlimited. */
  remainingAfter: number | null;
  /** True when combined usage already meets the new cap in enforce mode. */
  wouldBlockToday: boolean;
};

/** Impact of the draft's merged limit on today's combined usage (the "Apply today?" dialog). */
export function mergedLimitPreview(input: {
  draft: QuotaFormState;
  platformDefaults: { manual: number | null; automation: number | null };
  combinedUsed: number;
}): MergedLimitPreview {
  const { draft, platformDefaults, combinedUsed } = input;
  const newLimit = previewPooledLimit(
    draft.pooledLimitMode,
    draft.pooledLimitValue,
    platformDefaults,
    draft.providerReservePercent,
  );
  return {
    newLimit,
    remainingAfter: newLimit === null ? null : Math.max(0, newLimit - combinedUsed),
    wouldBlockToday: newLimit !== null && combinedUsed >= newLimit && draft.mode === "enforce",
  };
}

/**
 * Keeps only the known policy fields from untrusted input (the server action
 * payload). Unknown keys and wrong types are dropped; the policy engine
 * validates the rest.
 */
export function sanitizeQuotaPatch(input: unknown): EmailQuotaPolicyPatch {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  const raw = input as Record<string, unknown>;
  const patch: EmailQuotaPolicyPatch = {};

  if (typeof raw.mode === "string" && isQuotaMode(raw.mode)) patch.mode = raw.mode;
  if (typeof raw.timezone === "string") patch.timezone = raw.timezone.trim();
  if (typeof raw.manualLimitMode === "string" && isLimitMode(raw.manualLimitMode)) {
    patch.manualLimitMode = raw.manualLimitMode;
  }
  if (raw.manualLimitValue === null || typeof raw.manualLimitValue === "number") {
    patch.manualLimitValue = raw.manualLimitValue;
  }
  if (typeof raw.automationLimitMode === "string" && isLimitMode(raw.automationLimitMode)) {
    patch.automationLimitMode = raw.automationLimitMode;
  }
  if (raw.automationLimitValue === null || typeof raw.automationLimitValue === "number") {
    patch.automationLimitValue = raw.automationLimitValue;
  }
  if (typeof raw.pooledLimitMode === "string" && isLimitMode(raw.pooledLimitMode)) {
    patch.pooledLimitMode = raw.pooledLimitMode;
  }
  if (raw.pooledLimitValue === null || typeof raw.pooledLimitValue === "number") {
    patch.pooledLimitValue = raw.pooledLimitValue;
  }
  if (typeof raw.poolMode === "string" && isPoolMode(raw.poolMode)) patch.poolMode = raw.poolMode;
  if (typeof raw.providerReservePercent === "number") {
    patch.providerReservePercent = raw.providerReservePercent;
  }
  if (raw.confirm === true) patch.confirm = true;
  if (raw.cancelPendingTimezone === true) patch.cancelPendingTimezone = true;
  return patch;
}

import type { LlmCapability, LlmProvider } from "./llm-provider-fields";

/** Client-safe types for the AI provider test suite (no server-only imports). */

export type LlmTestErrorClass =
  | "key_rejected"
  | "model_not_found"
  | "rate_limited"
  | "out_of_credit"
  | "payload_rejected"
  | "provider_outage"
  | "timeout"
  | "unreachable"
  | "unknown";

export type LlmProbeKind = "text" | "json" | "vision" | "audio" | "embedding";

export type LlmTestStatus = "pass" | "warn" | "fail" | "skipped";

export type LlmTestStageId = "auth" | "models" | "probes" | "limits";

export type LlmTestStage = {
  id: LlmTestStageId;
  status: LlmTestStatus;
  ms: number | null;
  detail: string;
};

export type LlmTestProbe = {
  id: string;
  kind: LlmProbeKind;
  model: string;
  capabilities: LlmCapability[];
  status: LlmTestStatus;
  ms: number | null;
  detail: string;
  errorClass?: LlmTestErrorClass;
  httpStatus?: number;
  retryAfterSec?: number;
};

export type LlmTestLimits = {
  requestsRemaining?: number;
  requestsLimit?: number;
  tokensRemaining?: number;
  tokensLimit?: number;
  creditsRemaining?: number;
  retryAfterSec?: number;
};

export type LlmTestSummary = "pass" | "partial" | "fail";

export type LlmTestSuiteResult = {
  provider: LlmProvider;
  credentialIndex: number | null;
  /** True when the key under test was typed on the page and is not saved yet. */
  draft: boolean;
  envBacked: boolean;
  /** Last 4 characters of the key or token, never more. */
  keyHint: string | null;
  summary: LlmTestSummary;
  stages: LlmTestStage[];
  probes: LlmTestProbe[];
  limits: LlmTestLimits;
  durationMs: number;
  ranAt: string;
};

export type LlmDraftCredential = {
  apiKey?: string;
  accountId?: string;
  apiToken?: string;
};

export type LlmTestSuiteRequest = {
  provider: LlmProvider;
  /** Which saved key to test. Ignored when a draft is given. */
  credentialIndex?: number;
  /** Test a key that is not saved. Never stored, never logged. */
  draft?: LlmDraftCredential;
  /** Unsaved model edits for this provider, tested instead of the saved ones. */
  models?: Partial<Record<LlmCapability, string>>;
  /** Limit the probes to these capabilities. Default: every one the provider serves. */
  capabilities?: LlmCapability[];
};

export type LlmTestHistoryEntry = {
  provider: LlmProvider;
  credentialIndex: number;
  summary: LlmTestSummary;
  durationMs: number;
  ranAt: string;
};

export type LlmTestHistory = {
  /** False when the history table does not exist yet (migration not applied). */
  available: boolean;
  /** Latest run per `provider:credentialIndex`. */
  latest: Record<string, LlmTestSuiteResult>;
  recent: LlmTestHistoryEntry[];
};

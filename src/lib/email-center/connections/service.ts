/**
 * Connection lifecycle: save credentials, verify, activate or pause a route,
 * disconnect, send a test. Callers pass an already-authorized tenant and actor.
 * The server actions own the permission and management checks.
 *
 * Two save styles reach saveConnectionDraft: structured field actions (the
 * company settings screen) and a complete credential payload (the superadmin
 * screen builds it). Both end in the same validation and storage path.
 */

import { companySmtpProviderFor, type ConnectionStateRow } from "@/lib/email-center/contracts";
import { deriveActiveSendRoute, isReadyForSend } from "@/lib/email-center/engine/readiness";
import { readResendApiKeys } from "@/lib/email-center/engine/resolve-route";
import { createDiagnosticDeps, defaultSettingsRow, type DiagnosticDeps } from "@/lib/email-center/diagnostics/deps";
import { normalizeDeliveryInbox } from "@/lib/email-center/diagnostics/delivery-code";
import { verificationMessage, type VerificationMessageCode } from "@/lib/email-center/diagnostics/messages";
import {
  blankConnectionState,
  loadState,
  nowIsoAt,
  toConnectionView,
  type ConnectionView,
} from "@/lib/email-center/diagnostics/state";
import {
  isImapMailboxKey,
  isKnownConnectionKey,
  isPlatformConnectionKey,
  isPlatformTenant,
  isGmailConnectionKey,
  isSendConnectionKey,
  isSmtpInstanceKey,
} from "@/lib/email-center/diagnostics/stages";
import { fingerprintSecret } from "@/lib/email-center/secrets";
import { EmailStoreError } from "@/lib/email-center/store";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RESEND_KEYS = 10;
const TEST_SUBJECT = "Amekit Sales and Collect email test";

export type ConnectionActor = { userId: string; email: string };

/** keep leaves the stored value, replace sets a new one, remove clears it. */
export type ConnectionFieldAction<T> = { action: "keep" } | { action: "replace"; value: T } | { action: "remove" };

export type SmtpDraftInput = {
  host: string;
  port: number | string;
  /** Implicit TLS. Port 465 always uses TLS, whatever this is set to. Undefined keeps the stored value. */
  secure?: boolean;
  username: string;
  password: ConnectionFieldAction<string>;
};

export type MailboxDraftInput = {
  host: string;
  port: number | string;
  secure?: boolean;
  username: string;
  password: ConnectionFieldAction<string>;
};

export type ConnectionDraftInput = {
  /**
   * The route's own From address. Undefined keeps the stored one; an empty string clears it.
   * Each route owns its identity: saving a route never changes the company sender settings.
   */
  fromEmail?: string;
  /** The route's own From display name. Undefined keeps the stored one; an empty string clears it. */
  fromName?: string;
  /** The route's own Reply-To address. Undefined keeps the stored one; an empty string clears it. */
  replyTo?: string;
  /** Inbox that receives delivery codes. Undefined or blank keeps the stored one. */
  deliveryInboxEmail?: string;
  /**
   * Complete credential payload for the provider, already merged by the caller.
   * When set, it replaces the structured fields below for this connection.
   */
  credentials?: Record<string, unknown>;
  resendApiKeys?: ConnectionFieldAction<string[]>;
  smtp?: SmtpDraftInput;
  mailbox?: MailboxDraftInput;
  receiving?: {
    apiKey: ConnectionFieldAction<string>;
    webhookSecret: ConnectionFieldAction<string>;
  };
};

export type FieldErrors = Record<string, string>;

export type SaveDraftResult =
  | { status: "saved"; connection: ConnectionView }
  | { status: "refused"; code: VerificationMessageCode; message: string; fieldErrors?: FieldErrors };

export type ActivateRouteResult =
  | { status: "activated"; connection: ConnectionView }
  | { status: "replace_required"; currentKey: string; message: string }
  | { status: "refused"; code: VerificationMessageCode; message: string };

export type PauseRouteResult =
  | { status: "paused"; connection: ConnectionView; reason: string }
  | { status: "refused"; code: VerificationMessageCode; message: string; fieldErrors?: FieldErrors };

export type DisconnectRouteResult =
  | { status: "disconnected"; connection: ConnectionView }
  | { status: "refused"; code: VerificationMessageCode; message: string };

export type SendTestResult =
  | { status: "sent"; messageId: string; providerMessageId: string; connectionKey: string }
  | { status: "route_mismatch"; activeKey: string | null; message: string }
  | { status: "failed"; code: VerificationMessageCode; message: string }
  | { status: "refused"; code: VerificationMessageCode; message: string; fieldErrors?: FieldErrors };

export type CreateMailboxResult =
  | { status: "created"; connectionKey: string; connection: ConnectionView }
  | { status: "refused"; code: VerificationMessageCode; message: string; fieldErrors?: FieldErrors };

type Refusal = { status: "refused"; code: VerificationMessageCode; message: string; fieldErrors?: FieldErrors };

function refuse(code: VerificationMessageCode, fieldErrors?: FieldErrors): Refusal {
  return {
    status: "refused",
    code,
    message: verificationMessage(code),
    ...(fieldErrors && Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
  };
}

function tenantOf(tenantId: string): string | null {
  const tenant = tenantId.trim();
  return tenant ? tenant : null;
}

function storedString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function withoutKeys(record: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));
}

/** Returns the new value for one secret field. A blank value is never accepted. */
function resolveSecret(
  action: ConnectionFieldAction<string>,
  existing: string | undefined,
): { value: string } | { error: string } {
  if (action.action === "replace") {
    return action.value.length > 0 ? { value: action.value } : { error: "This field is required." };
  }
  if (action.action === "keep" && existing) return { value: existing };
  return { error: "This field is required." };
}

type ResendKeysResolution = { keys: string[]; removing: boolean } | { error: string };

/**
 * Resolves the Resend key field. Remove clears the list (no replacement needed).
 * Replace must give 1 to 10 keys, and keep needs at least one stored key.
 */
function resolveResendKeys(action: ConnectionFieldAction<string[]>, existing: string[]): ResendKeysResolution {
  if (action.action === "remove") return { keys: [], removing: true };
  if (action.action === "replace") {
    const keys = action.value.map((key) => key.trim()).filter(Boolean);
    if (keys.length < 1 || keys.length > MAX_RESEND_KEYS) {
      return { error: `Enter between 1 and ${MAX_RESEND_KEYS} Resend API keys.` };
    }
    return { keys, removing: false };
  }
  if (action.action === "keep" && existing.length > 0) return { keys: existing, removing: false };
  return { error: "Enter at least one Resend API key." };
}

function validateHost(host: unknown): string | null {
  const value = typeof host === "string" ? host.trim() : "";
  if (!value || value.length > 253 || /\s/.test(value)) return "Enter the server host name.";
  return null;
}

function validatePort(port: unknown): { port: number } | { error: string } {
  const value = typeof port === "number" ? port : Number(String(port ?? "").trim());
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    return { error: "Port must be a whole number from 1 to 65535." };
  }
  return { port: value };
}

function validateUsername(username: unknown): string | null {
  const value = typeof username === "string" ? username.trim() : "";
  if (!value || value.length > 320) return "Enter the sign-in name.";
  return null;
}

function keyIdentity(keys: string[]): string {
  const last = keys[0]?.slice(-4) ?? "";
  return `${keys.length} key${keys.length === 1 ? "" : "s"} ending ${last}`;
}

/** Fingerprint of a credential payload. Same algorithm the provider store uses. */
function credentialFingerprintOf(credentials: Record<string, unknown>): Promise<string> {
  return fingerprintSecret(JSON.stringify(credentials));
}

type PreparedDraft = {
  payload: Record<string, unknown>;
  redactedIdentity: string;
  /** True when a Resend send draft has no key left. The route then goes inactive. */
  removesKeys?: boolean;
  persist: (payload: Record<string, unknown>) => Promise<void>;
};

/**
 * Checks a Resend key list. An empty list is valid only for a removal. Any other
 * list must hold 1 to MAX_RESEND_KEYS keys.
 */
function checkResendKeyList(keys: string[], removing: boolean): { keys: string[] } | { error: string } {
  if (removing && keys.length === 0) return { keys };
  if (keys.length < 1 || keys.length > MAX_RESEND_KEYS) {
    return { error: `Enter between 1 and ${MAX_RESEND_KEYS} Resend API keys.` };
  }
  return { keys };
}

/** Builds and validates the payload for one key. Returns field errors instead of a draft when invalid. */
async function prepareDraft(
  deps: DiagnosticDeps,
  tenant: string,
  connectionKey: string,
  input: ConnectionDraftInput,
  actor: ConnectionActor,
  fieldErrors: FieldErrors,
): Promise<PreparedDraft | null> {
  const platformTenant = isPlatformTenant(tenant);
  const providerOptions = { usePlatformDefaults: false, enabled: true, updatedBy: actor.email };
  const readCompany = (provider: "resend" | "smtp" | "smtp_outlook" | "resend_receiving") =>
    deps.providers.getCompanyProviderCredentials(tenant, provider).then((row) => (row?.credentials ?? {}) as Record<string, unknown>);

  if (connectionKey === "managed_send") {
    if (input.credentials || input.resendApiKeys || input.smtp || input.mailbox || input.receiving) {
      fieldErrors.connection = "Amekit-managed sending uses Amekit Sales and Collect's own keys. Only the From address can change.";
      return null;
    }
    return { payload: {}, redactedIdentity: "Amekit Sales and Collect managed sending", persist: async () => undefined };
  }

  if (connectionKey === "resend_send") {
    const stored = await readCompany("resend");
    let payload: Record<string, unknown>;
    let removing: boolean;
    if (input.credentials) {
      // A complete payload with no keys comes from the superadmin Remove. Its builder
      // rejects a blank replacement before this point.
      payload = { ...input.credentials };
      removing = readResendApiKeys(payload).length === 0;
    } else {
      const resolved = resolveResendKeys(input.resendApiKeys ?? { action: "keep" }, readResendApiKeys(stored));
      if ("error" in resolved) {
        fieldErrors.resendApiKeys = resolved.error;
        return null;
      }
      removing = resolved.removing;
      // The legacy single apiKey is dropped here so a removed key cannot be read back from it.
      payload = { ...withoutKeys(stored, ["apiKey"]), apiKeys: resolved.keys };
    }
    const checked = checkResendKeyList(readResendApiKeys(payload), removing);
    if ("error" in checked) {
      fieldErrors.resendApiKeys = checked.error;
      return null;
    }
    return {
      payload: { ...payload, apiKeys: checked.keys },
      redactedIdentity: checked.keys.length > 0 ? keyIdentity(checked.keys) : "Sending key not set",
      removesKeys: checked.keys.length === 0,
      persist: (next) => deps.saveCompanyProvider(tenant, "resend", next, providerOptions),
    };
  }

  // A SMTP send mailbox (smtp_send:<instanceId>) keeps its own credentials; the fixed routes use the company provider row.
  if (connectionKey === "smtp_send" || connectionKey === "outlook_send" || isSmtpInstanceKey(connectionKey)) {
    const smtpProvider = companySmtpProviderFor(connectionKey);
    const instanceId = isSmtpInstanceKey(connectionKey) ? connectionKey.slice("smtp_send:".length) : null;
    const storedMailbox = instanceId ? await deps.smtpMailboxes.read(tenant, instanceId) : null;
    const stored = instanceId ? (storedMailbox ?? {}) : await readCompany(smtpProvider);
    const mailboxExists = storedMailbox !== null;
    let payload: Record<string, unknown>;
    if (input.credentials) {
      payload = { ...input.credentials };
    } else {
      const draft = input.smtp;
      const host = draft?.host ?? storedString(stored, "host") ?? "";
      const port = draft?.port ?? (typeof stored.port === "number" ? stored.port : "");
      const username = draft?.username ?? storedString(stored, "username") ?? "";
      const secret = resolveSecret(draft?.password ?? { action: "keep" }, storedString(stored, "password"));
      const secure = draft?.secure ?? stored.secure === true;
      payload = { ...stored, host: host.trim(), port, username: username.trim(), secure };
      if ("error" in secret) fieldErrors.smtpPassword = "Password is required.";
      else payload.password = secret.value;
    }
    const host = validateHost(payload.host);
    if (host) fieldErrors.smtpHost = host;
    const port = validatePort(payload.port);
    if ("error" in port) fieldErrors.smtpPort = port.error;
    else payload.port = port.port;
    const user = validateUsername(payload.username);
    if (user) fieldErrors.smtpUsername = user;
    if (!storedString(payload, "password")) fieldErrors.smtpPassword = "Password is required.";
    if (Object.keys(fieldErrors).length > 0) return null;
    // Port 465 is implicit TLS only, so the saved flag follows the port.
    const next = {
      ...payload,
      host: String(payload.host).trim(),
      username: String(payload.username).trim(),
      secure: payload.secure === true || payload.port === 465,
    };
    return {
      payload: next,
      redactedIdentity: `${next.username} at ${next.host}`,
      persist: async (value) => {
        if (!instanceId) return deps.saveCompanyProvider(tenant, smtpProvider, value, providerOptions);
        // A new mailbox is added (the company limit applies); a saved one is updated in place.
        const result = mailboxExists
          ? await deps.smtpMailboxes.update(tenant, instanceId, value)
          : await deps.smtpMailboxes.add(tenant, instanceId, value);
        if (!result.ok) throw new Error(result.reason);
      },
    };
  }

  if (connectionKey === "resend_receiving") {
    const stored = await readCompany("resend_receiving");
    let payload: Record<string, unknown>;
    if (input.credentials) {
      payload = { ...input.credentials };
    } else {
      const draft = input.receiving;
      const storedKeys = readResendApiKeys(stored);
      const apiKey = resolveSecret(
        draft?.apiKey ?? { action: "keep" },
        storedKeys[0],
      );
      const webhook = resolveSecret(draft?.webhookSecret ?? { action: "keep" }, storedString(stored, "webhookSecret"));
      if ("error" in apiKey) fieldErrors.receivingApiKey = "Resend Receiving API key is required.";
      if ("error" in webhook) fieldErrors.receivingWebhookSecret = "Webhook signing secret is required.";
      if (Object.keys(fieldErrors).length > 0 || "error" in apiKey || "error" in webhook) return null;
      payload = { ...stored, apiKeys: [apiKey.value], webhookSecret: webhook.value };
    }
    const keys = readResendApiKeys(payload);
    // A complete payload may leave the key or secret out when the superadmin screen removed it.
    // That draft needs verification, and verification reports what is still missing.
    if (!input.credentials) {
      const webhookSecret = storedString(payload, "webhookSecret");
      if (keys.length < 1) fieldErrors.receivingApiKey = "Resend Receiving API key is required.";
      if (!webhookSecret) fieldErrors.receivingWebhookSecret = "Webhook signing secret is required.";
      if (Object.keys(fieldErrors).length > 0) return null;
    }
    return {
      payload: { ...payload, apiKeys: keys },
      redactedIdentity: keys.length > 0 ? `Receiving ending ${keys[0]?.slice(-4)}` : "Receiving key not set",
      persist: (value) => deps.saveCompanyProvider(tenant, "resend_receiving", value, providerOptions),
    };
  }

  if (isImapMailboxKey(connectionKey)) {
    const instanceId = connectionKey.slice("imap_mailbox:".length);
    const stored = await deps.mailboxes.read(tenant, instanceId);
    if (!stored) return null;
    const draft = input.mailbox;
    const host = draft?.host ?? storedString(stored, "host") ?? "";
    const port = draft?.port ?? (typeof stored.port === "number" ? stored.port : "");
    const username = draft?.username ?? storedString(stored, "username") ?? "";
    const secret = resolveSecret(draft?.password ?? { action: "keep" }, storedString(stored, "password"));
    const hostError = validateHost(host);
    if (hostError) fieldErrors.mailboxHost = hostError;
    const portResult = validatePort(port);
    if ("error" in portResult) fieldErrors.mailboxPort = portResult.error;
    const userError = validateUsername(username);
    if (userError) fieldErrors.mailboxUsername = userError;
    if ("error" in secret) fieldErrors.mailboxPassword = "Password is required.";
    if (Object.keys(fieldErrors).length > 0 || "error" in portResult || "error" in secret) return null;
    const secure = draft?.secure ?? (typeof stored.secure === "boolean" ? stored.secure : portResult.port === 993);
    const payload: Record<string, unknown> = {
      host: host.trim(),
      port: portResult.port,
      secure,
      username: username.trim(),
      password: secret.value,
    };
    return {
      payload,
      redactedIdentity: `${String(payload.username)} at ${String(payload.host)}`,
      persist: async (value) => {
        const result = await deps.mailboxes.update(tenant, instanceId, value);
        if (!result.ok) throw new EmailStoreError("Mailbox not found.", "NOT_FOUND");
      },
    };
  }

  if (platformTenant || isPlatformConnectionKey(connectionKey)) {
    fieldErrors.connection = "Platform routes are saved from Platform settings.";
    return null;
  }
  fieldErrors.connection = "This connection cannot be saved here.";
  return null;
}

/**
 * Saves credentials for one connection and sets it to needs_verification.
 * The change clears any verification run and any stored delivery code.
 */
export async function saveConnectionDraft(
  tenantId: string,
  connectionKey: string,
  input: ConnectionDraftInput,
  actor: ConnectionActor,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<SaveDraftResult> {
  const tenant = tenantOf(tenantId);
  if (!tenant) return refuse("VALIDATION_FAILED");
  if (!isKnownConnectionKey(connectionKey)) return refuse("VERIFY_UNKNOWN_CONNECTION");
  if (isGmailConnectionKey(connectionKey)) {
    return refuse("VERIFY_INVALID_STATE", { connection: "Connect Google sign-in to set up Gmail." });
  }

  const nowIso = nowIsoAt(deps.now());
  const fieldErrors: FieldErrors = {};

  // Route identity: undefined keeps the stored value, an empty string clears it.
  let fromEmail: string | undefined;
  if (input.fromEmail !== undefined) {
    const fromInput = input.fromEmail.trim();
    if (fromInput && (fromInput.length > 254 || !EMAIL_PATTERN.test(fromInput))) {
      fieldErrors.fromEmail = "Enter a valid From email address.";
    } else {
      fromEmail = fromInput;
    }
  }
  let fromName: string | undefined;
  if (input.fromName !== undefined) {
    const nameInput = input.fromName.trim();
    if (nameInput.length > 120) fieldErrors.fromName = "Enter a shorter sender name.";
    else fromName = nameInput;
  }
  let replyTo: string | undefined;
  if (input.replyTo !== undefined) {
    const replyInput = input.replyTo.trim().toLowerCase();
    if (replyInput && (replyInput.length > 254 || !EMAIL_PATTERN.test(replyInput))) {
      fieldErrors.replyTo = "Enter a valid Reply-To email address.";
    } else {
      replyTo = replyInput;
    }
  }

  let deliveryInbox: string | undefined;
  if (input.deliveryInboxEmail?.trim()) {
    const checked = normalizeDeliveryInbox(input.deliveryInboxEmail);
    if (checked.ok) deliveryInbox = checked.email;
    else fieldErrors.deliveryInboxEmail = checked.message;
  }

  const existingState: ConnectionStateRow =
    (await loadState(deps, tenant, connectionKey)) ?? blankConnectionState(tenant, connectionKey, nowIso);
  if (isImapMailboxKey(connectionKey) && !(await deps.mailboxes.read(tenant, connectionKey.slice("imap_mailbox:".length)))) {
    return refuse("VERIFY_UNKNOWN_CONNECTION");
  }

  const prepared = await prepareDraft(deps, tenant, connectionKey, input, actor, fieldErrors);
  if (!prepared || Object.keys(fieldErrors).length > 0) {
    if (Object.keys(fieldErrors).length === 0) fieldErrors.connection = "Check the details and try again.";
    return refuse("VALIDATION_FAILED", fieldErrors);
  }

  try {
    if (connectionKey !== "managed_send") await prepared.persist(prepared.payload);

    // Route resolution needs a settings row, so one is created when missing. Platform routes have no company
    // settings row. Saving a route never writes the company sender identity: each route owns its own.
    if (!isPlatformTenant(tenant)) {
      const storedSettings = await deps.settings.getCompanySettings(tenant);
      if (!storedSettings) {
        await deps.settings.upsertCompanySettings({ ...defaultSettingsRow(tenant, nowIso), updatedBy: actor.email, updatedAt: nowIso });
      }
    }

    // Removing every Resend key leaves the route with nothing to send through, so it goes
    // inactive and stops being the company's active send route.
    const deactivates = prepared.removesKeys === true;
    if (deactivates && !isPlatformTenant(tenant)) {
      const current = await deps.settings.getCompanySettings(tenant);
      if (current && current.activeSendKey === connectionKey) {
        await deps.settings.upsertCompanySettings({ ...current, activeSendKey: "", updatedBy: actor.email, updatedAt: nowIso });
      }
    }

    const fromChangedOnRoute = fromEmail !== undefined && fromEmail.toLowerCase() !== existingState.outboundIdentityEmail.toLowerCase();
    const platformFrom = isPlatformTenant(tenant) && fromEmail ? fromEmail : existingState.outboundIdentityEmail;
    const fingerprint =
      connectionKey === "managed_send"
        ? existingState.credentialFingerprint
        : await credentialFingerprintOf(prepared.payload);
    const saved: ConnectionStateRow = {
      ...existingState,
      // Resend remove: the route is back to not configured, with no verification left behind.
      ...(deactivates ? { active: false, lastVerifiedAt: null } : {}),
      health: deactivates ? "not_configured" : "needs_verification",
      failureCode: "",
      failureMessage: "",
      credentialFingerprint: fingerprint,
      redactedIdentity: prepared.redactedIdentity,
      deliveryInboxEmail: deliveryInbox ?? existingState.deliveryInboxEmail,
      // A company Resend route keeps the From entered on this route; verification checks it.
      outboundIdentityEmail: isPlatformTenant(tenant)
        ? platformFrom
        : fromChangedOnRoute
          ? (fromEmail ?? "")
          : existingState.outboundIdentityEmail,
      outboundIdentityName: isPlatformTenant(tenant) ? existingState.outboundIdentityName : (fromName ?? existingState.outboundIdentityName),
      replyToEmail: isPlatformTenant(tenant) ? existingState.replyToEmail : (replyTo ?? existingState.replyToEmail),
      outboundIdentityVerifiedAt: fromChangedOnRoute ? null : existingState.outboundIdentityVerifiedAt,
      currentDiagnosticToken: null,
      diagnosticStartedAt: null,
      diagnosticExpiresAt: null,
      deliveryCodeHash: "",
      deliveryCodeExpiresAt: null,
      diagnosticStages: [],
      updatedByEmail: actor.email,
      updatedAt: nowIso,
    };
    await deps.states.upsertConnectionState(saved);
    return { status: "saved", connection: toConnectionView(saved) };
  } catch {
    return refuse("VERIFY_INVALID_STATE", { connection: "The details could not be saved. Try again." });
  }
}

/** Creates one IMAP mailbox and its connection row (imap_mailbox:<instanceId>). Limit: 10 per company. */
export async function createMailboxDraft(
  tenantId: string,
  input: MailboxDraftInput,
  actor: ConnectionActor,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<CreateMailboxResult> {
  const tenant = tenantOf(tenantId);
  if (!tenant) return refuse("VALIDATION_FAILED");
  const fieldErrors: FieldErrors = {};
  const hostError = validateHost(input.host);
  if (hostError) fieldErrors.mailboxHost = hostError;
  const portResult = validatePort(input.port);
  if ("error" in portResult) fieldErrors.mailboxPort = portResult.error;
  const userError = validateUsername(input.username);
  if (userError) fieldErrors.mailboxUsername = userError;
  if (input.password.action !== "replace" || input.password.value.length === 0) {
    fieldErrors.mailboxPassword = "Password is required.";
  }
  if (Object.keys(fieldErrors).length > 0 || "error" in portResult || input.password.action !== "replace") {
    return refuse("VALIDATION_FAILED", fieldErrors);
  }

  const credentials: Record<string, unknown> = {
    host: input.host.trim(),
    port: portResult.port,
    secure: input.secure ?? portResult.port === 993,
    username: input.username.trim(),
    password: input.password.value,
  };
  const added = await deps.mailboxes.add(tenant, credentials);
  if (!added.ok) return refuse("VALIDATION_FAILED", { mailbox: "Up to 10 mailboxes can be connected." });

  const connectionKey = `imap_mailbox:${added.instanceId}`;
  const nowIso = nowIsoAt(deps.now());
  const row: ConnectionStateRow = {
    ...blankConnectionState(tenant, connectionKey, nowIso),
    health: "needs_verification",
    credentialFingerprint: await credentialFingerprintOf(credentials),
    redactedIdentity: `${String(credentials.username)} at ${String(credentials.host)}`,
    updatedByEmail: actor.email,
  };
  await deps.states.upsertConnectionState(row);
  return { status: "created", connectionKey, connection: toConnectionView(row) };
}

/**
 * Makes a verified route the active one. Requires health ready and lastVerifiedAt.
 * With another active send route, returns replace_required until the caller
 * retries with replaceActive. Receiving and mailbox routes are activated directly.
 */
export async function activateRoute(
  tenantId: string,
  connectionKey: string,
  actor: ConnectionActor,
  options: { replaceActive?: boolean } = {},
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<ActivateRouteResult> {
  const tenant = tenantOf(tenantId);
  if (!tenant) return refuse("VALIDATION_FAILED");
  if (!isKnownConnectionKey(connectionKey)) return refuse("VERIFY_UNKNOWN_CONNECTION");

  const row = await loadState(deps, tenant, connectionKey);
  if (!row) return refuse("ROUTE_NOT_READY");
  if (row.active) return { status: "activated", connection: toConnectionView(row) };
  if (row.health !== "ready" || !row.lastVerifiedAt) return refuse("ROUTE_NOT_READY");

  const nowIso = nowIsoAt(deps.now());
  if (!isSendConnectionKey(connectionKey)) {
    const activated: ConnectionStateRow = { ...row, active: true, updatedByEmail: actor.email, updatedAt: nowIso };
    await deps.states.upsertConnectionState(activated);
    return { status: "activated", connection: toConnectionView(activated) };
  }

  const states = await deps.states.listConnectionStates(tenant);
  const others = states.filter(
    (state) => state.connectionKey !== connectionKey && state.active && state.capabilities.includes("send"),
  );
  const [current] = others;
  if (current && !options.replaceActive) {
    return {
      status: "replace_required",
      currentKey: current.connectionKey,
      message: `${current.connectionKey} is the active send route. Confirm to replace it.`,
    };
  }

  try {
    await deps.states.activateSendRoute(tenant, connectionKey);
  } catch (err) {
    if (err instanceof EmailStoreError) return refuse("ROUTE_NOT_READY");
    throw err;
  }

  const activated: ConnectionStateRow = {
    ...row,
    active: true,
    failureMessage: "",
    updatedByEmail: actor.email,
    updatedAt: nowIso,
  };
  await deps.states.upsertConnectionState(activated);

  if (!isPlatformTenant(tenant)) {
    const settings = await deps.settings.getCompanySettings(tenant);
    if (settings) {
      await deps.settings.upsertCompanySettings({
        ...settings,
        activeSendKey: connectionKey,
        updatedBy: actor.email,
        updatedAt: nowIso,
      });
    }
  }
  return { status: "activated", connection: toConnectionView(activated) };
}

/** Pauses a connection. The operator's reason is required, kept on the row (failureMessage), and returned. */
export async function pauseRoute(
  tenantId: string,
  connectionKey: string,
  reason: string,
  actor: ConnectionActor,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<PauseRouteResult> {
  const tenant = tenantOf(tenantId);
  if (!tenant) return refuse("VALIDATION_FAILED");
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (!trimmed || trimmed.length > 200) {
    return refuse("VALIDATION_FAILED", { reason: "Enter a reason, up to 200 characters." });
  }
  if (!isKnownConnectionKey(connectionKey)) return refuse("VERIFY_UNKNOWN_CONNECTION");

  const row = await loadState(deps, tenant, connectionKey);
  if (!row) return refuse("VERIFY_UNKNOWN_CONNECTION");
  const nowIso = nowIsoAt(deps.now());
  const paused: ConnectionStateRow = {
    ...row,
    active: false,
    failureMessage: trimmed,
    updatedByEmail: actor.email,
    updatedAt: nowIso,
  };
  await deps.states.upsertConnectionState(paused);

  if (!isPlatformTenant(tenant)) {
    const settings = await deps.settings.getCompanySettings(tenant);
    if (settings && settings.activeSendKey === connectionKey) {
      await deps.settings.upsertCompanySettings({ ...settings, activeSendKey: "", updatedBy: actor.email, updatedAt: nowIso });
    }
  }
  return { status: "paused", connection: toConnectionView(paused), reason: trimmed };
}

const GMAIL_ROUTE_KEYS = ["gmail_send", "gmail_mailbox"] as const;

/**
 * Gmail send and Gmail mailbox share one OAuth grant. Disconnecting either key clears the grant
 * (Google revoke is best-effort, inside deps.disconnectGmailGrant) and resets both Gmail routes.
 */
async function disconnectGmailRoutes(
  tenant: string,
  connectionKey: string,
  actor: ConnectionActor,
  deps: DiagnosticDeps,
): Promise<DisconnectRouteResult> {
  const nowIso = nowIsoAt(deps.now());
  await deps.disconnectGmailGrant(tenant, actor);

  let requested: ConnectionStateRow | null = null;
  for (const key of GMAIL_ROUTE_KEYS) {
    const row = (await loadState(deps, tenant, key)) ?? blankConnectionState(tenant, key, nowIso);
    const cleared = clearedRouteState(row, actor, nowIso);
    await deps.states.upsertConnectionState(cleared);
    if (key === connectionKey) requested = cleared;
  }

  if (!isPlatformTenant(tenant)) {
    const settings = await deps.settings.getCompanySettings(tenant);
    if (settings && (GMAIL_ROUTE_KEYS as readonly string[]).includes(settings.activeSendKey)) {
      await deps.settings.upsertCompanySettings({ ...settings, activeSendKey: "", updatedBy: actor.email, updatedAt: nowIso });
    }
  }
  return { status: "disconnected", connection: toConnectionView(requested ?? blankConnectionState(tenant, connectionKey, nowIso)) };
}


/** The state a route is left in after disconnect: not configured, with every credential-derived field cleared. */
function clearedRouteState(row: ConnectionStateRow, actor: ConnectionActor, nowIso: string): ConnectionStateRow {
  return {
    ...row,
    health: "not_configured",
    active: false,
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "",
    redactedIdentity: "",
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [],
    lastVerifiedAt: null,
    updatedByEmail: actor.email,
    updatedAt: nowIso,
  };
}

/**
 * The single disconnect path. Clears the connection's stored credentials and
 * sets it to not_configured, deactivates it, and clears the company's active send
 * key when it was this route. Shared fields such as the Resend send-webhook
 * secret are kept. Gmail keys clear the OAuth grant through disconnectGmailRoutes.
 * resend_receiving also cancels a pending request. IMAP mailboxes are removed.
 */
export async function disconnectRoute(
  tenantId: string,
  connectionKey: string,
  actor: ConnectionActor,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<DisconnectRouteResult> {
  const tenant = tenantOf(tenantId);
  if (!tenant) return refuse("VALIDATION_FAILED");
  if (!isKnownConnectionKey(connectionKey)) return refuse("VERIFY_UNKNOWN_CONNECTION");
  if (isGmailConnectionKey(connectionKey)) return disconnectGmailRoutes(tenant, connectionKey, actor, deps);
  const nowIso = nowIsoAt(deps.now());
  const options = { enabled: false, updatedBy: actor.email };
  const companyOptions = { usePlatformDefaults: false, ...options };

  if (isPlatformTenant(tenant)) {
    if (connectionKey === "platform_resend_send") {
      const stored = await deps.providers.getPlatformProviderCredentials("resend");
      await deps.savePlatformProvider("resend", withoutKeys((stored?.credentials ?? {}) as Record<string, unknown>, ["apiKeys"]), options);
    } else if (connectionKey === "platform_smtp_send") {
      await deps.savePlatformProvider("smtp", {}, options);
    } else if (connectionKey === "platform_resend_receiving") {
      await deps.savePlatformProvider("resend_receiving", {}, options);
    }
  } else if (connectionKey === "resend_send") {
    const stored = await deps.providers.getCompanyProviderCredentials(tenant, "resend");
    const kept = withoutKeys((stored?.credentials ?? {}) as Record<string, unknown>, ["apiKeys"]);
    await deps.saveCompanyProvider(tenant, "resend", kept, companyOptions);
  } else if (connectionKey === "smtp_send" || connectionKey === "outlook_send") {
    // Each SMTP route clears its own record. Outlook never touches the SMTP login that Custom SMTP uses.
    await deps.saveCompanyProvider(tenant, companySmtpProviderFor(connectionKey), {}, companyOptions);
  } else if (connectionKey === "resend_receiving") {
    await deps.saveCompanyProvider(tenant, "resend_receiving", {}, companyOptions);
    // A pending Resend Receiving request was made with these credentials, so it is cancelled too.
    await deps.cancelPendingResendRequests(tenant);
  } else if (isImapMailboxKey(connectionKey)) {
    await deps.mailboxes.remove(tenant, connectionKey.slice("imap_mailbox:".length));
  } else if (isSmtpInstanceKey(connectionKey)) {
    // Removing one SMTP mailbox deletes only its own credentials; other mailboxes keep theirs.
    await deps.smtpMailboxes.remove(tenant, connectionKey.slice("smtp_send:".length));
  }

  // Only this route's state resets: every route now owns its own credential record.
  const resetKeys = [connectionKey];
  let requested: ConnectionStateRow | null = null;
  for (const key of resetKeys) {
    const row = (await loadState(deps, tenant, key)) ?? blankConnectionState(tenant, key, nowIso);
    const cleared = clearedRouteState(row, actor, nowIso);
    await deps.states.upsertConnectionState(cleared);
    if (key === connectionKey) requested = cleared;
  }

  if (!isPlatformTenant(tenant)) {
    const settings = await deps.settings.getCompanySettings(tenant);
    if (settings && resetKeys.includes(settings.activeSendKey)) {
      await deps.settings.upsertCompanySettings({ ...settings, activeSendKey: "", updatedBy: actor.email, updatedAt: nowIso });
    }
  }
  return { status: "disconnected", connection: toConnectionView(requested ?? blankConnectionState(tenant, connectionKey, nowIso)) };
}

function testBody(connectionKey: string): { html: string; text: string } {
  const text = `This is a test email from Amekit Sales and Collect, sent through the ${connectionKey} connection. No action is needed.`;
  return { html: `<p>${text}</p>`, text };
}

/**
 * Sends a test through the active send route. The tested connection must be
 * that route and ready, or the send is refused as route_mismatch.
 */
export async function sendTestEmail(
  tenantId: string,
  connectionKey: string,
  toEmail: string,
  actor: ConnectionActor,
  deps: DiagnosticDeps = createDiagnosticDeps(),
): Promise<SendTestResult> {
  const tenant = tenantOf(tenantId);
  if (!tenant) return refuse("VALIDATION_FAILED");
  const to = toEmail.trim();
  if (!EMAIL_PATTERN.test(to) || to.length > 254) {
    return refuse("VALIDATION_FAILED", { toEmail: "Enter a valid email address." });
  }

  const platform = isPlatformTenant(tenant);
  const states: ConnectionStateRow[] = await deps.states.listConnectionStates(tenant);
  const activeKey = deriveActiveSendRoute(states);
  if (activeKey !== connectionKey) {
    return {
      status: "route_mismatch",
      activeKey,
      message: activeKey
        ? verificationMessage("ROUTE_MISMATCH")
        : "No send route is active yet. Verify a connection and make it the active route first.",
    };
  }
  const row = states.find((state) => state.connectionKey === connectionKey);
  if (!row || !isReadyForSend(row)) return refuse("ROUTE_NOT_READY");
  if (!platform) {
    const settings = await deps.settings.getCompanySettings(tenant);
    if (!settings) return refuse("ROUTE_NOT_READY");
  }

  const body = testBody(connectionKey);
  const result = await deps.sendEmail({
    tenantId: tenant,
    lane: "system",
    purpose: "send_test",
    to,
    subject: TEST_SUBJECT,
    html: body.html,
    text: body.text,
    sentByUserId: actor.userId,
  });
  if (!result.ok) return { status: "failed", code: result.code, message: verificationMessage(result.code) };
  // Platform mail always reports the platform fallback flag, so only the route key is compared there.
  const fellBack = !platform && result.usedPlatformFallback;
  if (fellBack || result.connectionKey !== connectionKey) {
    return { status: "route_mismatch", activeKey: result.connectionKey, message: verificationMessage("ROUTE_MISMATCH") };
  }
  return {
    status: "sent",
    messageId: result.messageId,
    providerMessageId: result.providerMessageId,
    connectionKey: result.connectionKey,
  };
}

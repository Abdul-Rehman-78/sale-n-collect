import { createHash } from "node:crypto";

export const WHATSAPP_KEY_VERSION = 1;

export type WhatsAppManagementMode = "admin_managed" | "superadmin_managed";
export type WhatsAppAccountSource = "platform" | "own";
export type WhatsAppConnectionHealth = "unknown" | "ready" | "failing";

export type CompanyWhatsAppConnection = {
  tenantId: string;
  managementMode: WhatsAppManagementMode;
  accountSource: WhatsAppAccountSource;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  accessTokenEncrypted: string;
  keyVersion: number;
  credentialFingerprint: string;
  health: WhatsAppConnectionHealth;
  failureCode: string;
  failureMessage: string;
  lastVerifiedAt: string;
  connectedByUserId: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WhatsAppSendingAccount =
  | {
      status: "ready";
      source: WhatsAppAccountSource;
      accessToken: string;
      phoneNumberId: string;
      wabaId: string | null;
      tenantId: string;
    }
  | { status: "skipped"; reason: "disabled" | "unconfigured" | "company_not_ready" };

export type CompanyWhatsAppView = {
  canEdit: boolean;
  managementMode: WhatsAppManagementMode;
  accountSource: WhatsAppAccountSource;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  hasCredentials: boolean;
  health: WhatsAppConnectionHealth;
  failureCode: string;
  failureMessage: string;
  lastVerifiedAt: string;
  updatedAt: string;
  platformDisplayPhoneNumber: string | null;
};

export type WhatsAppPhoneTestResult =
  | { ok: true; displayPhoneNumber: string | null }
  | { ok: false; code: string; message: string };

export function fingerprintAccessToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function emptyCompanyWhatsAppConnection(
  tenantId: string,
  now: string,
): CompanyWhatsAppConnection {
  return {
    tenantId,
    managementMode: "admin_managed",
    accountSource: "platform",
    wabaId: "",
    phoneNumberId: "",
    displayPhoneNumber: "",
    accessTokenEncrypted: "",
    keyVersion: WHATSAPP_KEY_VERSION,
    credentialFingerprint: "",
    health: "unknown",
    failureCode: "",
    failureMessage: "",
    lastVerifiedAt: "",
    connectedByUserId: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function canEditCompanyWhatsApp(
  role: string,
  managementMode: WhatsAppManagementMode,
): boolean {
  if (role === "superadmin") return true;
  return role === "admin" && managementMode === "admin_managed";
}

export function assessCompanyWhatsAppWrite(args: {
  role: string;
  sessionTenantId: string;
  targetTenantId: string;
  managementMode: WhatsAppManagementMode;
}): { ok: true } | { ok: false; message: string } {
  const target = args.targetTenantId.trim();
  if (!target || target === "platform") {
    return { ok: false, message: "Choose a company before saving WhatsApp." };
  }
  if (args.role !== "superadmin" && args.sessionTenantId !== target) {
    return { ok: false, message: "You can only update WhatsApp for your company." };
  }
  if (!canEditCompanyWhatsApp(args.role, args.managementMode)) {
    if (args.role === "admin") {
      return { ok: false, message: "WhatsApp for this company is managed by the platform." };
    }
    return { ok: false, message: "You do not have access to change WhatsApp for this company." };
  }
  return { ok: true };
}

export function resolveSendingAccount(args: {
  tenantId: string;
  row: CompanyWhatsAppConnection | null;
  platformEnabled: boolean;
  platformCredentials: { accessToken: string; phoneNumberId: string } | null;
  decryptedToken: string | null;
  decryptFailed: boolean;
}): WhatsAppSendingAccount {
  const row = args.row;
  if (!row || row.accountSource === "platform") {
    if (!args.platformEnabled) return { status: "skipped", reason: "disabled" };
    if (!args.platformCredentials) return { status: "skipped", reason: "unconfigured" };
    return {
      status: "ready",
      source: "platform",
      accessToken: args.platformCredentials.accessToken,
      phoneNumberId: args.platformCredentials.phoneNumberId,
      wabaId: null,
      tenantId: args.tenantId,
    };
  }

  if (
    row.health !== "ready" ||
    !row.phoneNumberId ||
    !row.accessTokenEncrypted ||
    args.decryptFailed ||
    !args.decryptedToken
  ) {
    return { status: "skipped", reason: "company_not_ready" };
  }

  return {
    status: "ready",
    source: "own",
    accessToken: args.decryptedToken,
    phoneNumberId: row.phoneNumberId,
    wabaId: row.wabaId || null,
    tenantId: args.tenantId,
  };
}

export function applyPlatformSource(
  current: CompanyWhatsAppConnection,
  now: string,
  userId: string,
): CompanyWhatsAppConnection {
  return {
    ...current,
    accountSource: "platform",
    health: "unknown",
    failureCode: "",
    failureMessage: "",
    lastVerifiedAt: "",
    updatedBy: userId,
    updatedAt: now,
  };
}

export function applyPlatformTest(
  current: CompanyWhatsAppConnection,
  test: WhatsAppPhoneTestResult,
  now: string,
  userId: string,
): CompanyWhatsAppConnection {
  if (test.ok) {
    return {
      ...current,
      accountSource: "platform",
      health: "ready",
      failureCode: "",
      failureMessage: "",
      lastVerifiedAt: now,
      updatedBy: userId,
      updatedAt: now,
    };
  }
  return {
    ...current,
    accountSource: "platform",
    health: "failing",
    failureCode: test.code,
    failureMessage: test.message,
    lastVerifiedAt: now,
    updatedBy: userId,
    updatedAt: now,
  };
}

export function applyOwnAccountTest(
  current: CompanyWhatsAppConnection,
  input: {
    wabaId: string;
    phoneNumberId: string;
    displayPhoneNumber: string;
    accessTokenEncrypted: string;
    credentialFingerprint: string;
    test: WhatsAppPhoneTestResult;
    now: string;
    userId: string;
  },
): CompanyWhatsAppConnection {
  const base: CompanyWhatsAppConnection = {
    ...current,
    wabaId: input.wabaId,
    phoneNumberId: input.phoneNumberId,
    displayPhoneNumber: input.displayPhoneNumber,
    accessTokenEncrypted: input.accessTokenEncrypted,
    credentialFingerprint: input.credentialFingerprint,
    keyVersion: WHATSAPP_KEY_VERSION,
    updatedBy: input.userId,
    updatedAt: input.now,
  };

  if (input.test.ok) {
    return {
      ...base,
      accountSource: "own",
      displayPhoneNumber: input.test.displayPhoneNumber?.trim() || input.displayPhoneNumber,
      health: "ready",
      failureCode: "",
      failureMessage: "",
      lastVerifiedAt: input.now,
      connectedByUserId: input.userId,
    };
  }

  if (current.accountSource === "own") {
    return {
      ...base,
      accountSource: "own",
      health: "failing",
      failureCode: input.test.code,
      failureMessage: input.test.message,
      lastVerifiedAt: input.now,
    };
  }

  return {
    ...base,
    accountSource: "platform",
    health: "unknown",
    failureCode: input.test.code,
    failureMessage: input.test.message,
    lastVerifiedAt: "",
  };
}

export function applyRemoveCompanyWhatsApp(
  current: CompanyWhatsAppConnection,
  now: string,
  userId: string,
): CompanyWhatsAppConnection {
  return {
    ...current,
    accountSource: "platform",
    wabaId: "",
    phoneNumberId: "",
    displayPhoneNumber: "",
    accessTokenEncrypted: "",
    credentialFingerprint: "",
    health: "unknown",
    failureCode: "",
    failureMessage: "",
    lastVerifiedAt: "",
    connectedByUserId: null,
    updatedBy: userId,
    updatedAt: now,
  };
}

const META_ID = /^\d{6,}$/;

export function validateOwnAccountFields(input: {
  wabaId: string;
  phoneNumberId: string;
  hasToken: boolean;
}): { ok: true } | { ok: false; message: string } {
  const wabaId = input.wabaId.trim();
  const phoneNumberId = input.phoneNumberId.trim();
  if (!META_ID.test(wabaId)) {
    return { ok: false, message: "Enter the WhatsApp Business Account ID from Meta." };
  }
  if (!META_ID.test(phoneNumberId)) {
    return { ok: false, message: "Enter the WhatsApp phone number ID from Meta." };
  }
  if (!input.hasToken) {
    return { ok: false, message: "Enter the permanent system user access token." };
  }
  return { ok: true };
}

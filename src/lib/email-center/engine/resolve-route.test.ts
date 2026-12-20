import { describe, expect, it } from "vitest";
import {
  PLATFORM_TENANT_ID,
  type CompanyEmailSettingsRow,
  type ConnectionStateRow,
} from "../contracts";
import {
  readEnvSmtpCredentials,
  readResendFallbacks,
  readSmtpCredentials,
  resolveRoute,
  transportForConnectionKey,
  type ResolveRouteInput,
} from "./resolve-route";

const TENANT = "acme";

function state(
  tenantId: string,
  connectionKey: string,
  overrides: Partial<ConnectionStateRow> = {},
): ConnectionStateRow {
  return {
    tenantId,
    connectionKey,
    capabilities: ["send"],
    active: true,
    health: "ready",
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
    updatedByEmail: "",
    updatedAt: "2026-11-07T00:00:00.000Z",
    ...overrides,
  };
}

const SETTINGS: CompanyEmailSettingsRow = {
  tenantId: TENANT,
  managementMode: "admin_managed",
  allowGmailOAuth: false,
  allowReadyRouteSelection: true,
  senderName: "",
  senderEmail: "",
  replyTo: "",
  defaultCc: [],
  defaultBcc: [],
  signature: "",
  bankDetails: "",
  syncLookbackMinutes: 60,
  syncKeywords: [],
  activeSendKey: "",
  updatedBy: "",
  updatedAt: "2026-11-07T00:00:00.000Z",
};

function input(overrides: Partial<ResolveRouteInput> = {}): ResolveRouteInput {
  return {
    lane: "manual",
    companySettings: SETTINGS,
    companyProviders: {},
    platformProviders: {},
    connectionStates: [],
    env: {},
    ...overrides,
  };
}

const COMPANY_RESEND = {
  usePlatformDefaults: false,
  enabled: true,
  credentials: { apiKeys: ["re_company_key_0000000001"] },
};
const PLATFORM_RESEND = {
  enabled: true,
  credentials: { apiKeys: ["re_platform_key_000000001"] },
};

describe("resolveRoute: company routes", () => {
  it("uses the active ready company route with company credentials", () => {
    const route = resolveRoute(
      input({
        companyProviders: { resend: COMPANY_RESEND },
        connectionStates: [state(TENANT, "resend_send")],
      }),
    );
    expect(route).toMatchObject({
      connectionKey: "resend_send",
      transport: "resend",
      usedPlatformFallback: false,
      credentials: {
        transport: "resend",
        apiKeys: ["re_company_key_0000000001"],
        source: "company",
      },
    });
  });

  it("returns null for manual lane when the active company route is not ready", () => {
    const route = resolveRoute(
      input({
        companyProviders: { resend: COMPANY_RESEND },
        connectionStates: [state(TENANT, "resend_send", { health: "degraded" })],
      }),
    );
    expect(route).toBeNull();
  });

  it("never falls back to platform for manual or automation lanes", () => {
    const states = [
      state(TENANT, "resend_send", { health: "blocked" }),
      state(PLATFORM_TENANT_ID, "platform_resend_send"),
    ];
    for (const lane of ["manual", "automation"] as const) {
      const route = resolveRoute(
        input({
          lane,
          companyProviders: { resend: COMPANY_RESEND },
          platformProviders: { resend: PLATFORM_RESEND },
          connectionStates: states,
          env: { RESEND_API_KEY: "re_env_key_0000000000" },
        }),
      );
      expect(route).toBeNull();
    }
  });

  it("uses Amekit-managed sending when the company has no active send route of its own", () => {
    for (const lane of ["manual", "automation"] as const) {
      const route = resolveRoute(
        input({
          lane,
          companyProviders: { resend: COMPANY_RESEND },
          platformProviders: { resend: PLATFORM_RESEND },
          connectionStates: [
            state(TENANT, "smtp_send", { active: false }),
            state(PLATFORM_TENANT_ID, "platform_resend_send"),
          ],
        }),
      );
      expect(route).toMatchObject({
        connectionKey: "managed_send",
        transport: "resend",
        usedPlatformFallback: true,
        platformFromName: null,
        credentials: { transport: "resend", apiKeys: ["re_platform_key_000000001"], source: "platform" },
      });
    }
  });

  it("uses Amekit-managed sending for a company with no settings row yet", () => {
    const route = resolveRoute(
      input({ companySettings: null, companyTenantId: TENANT, platformProviders: { resend: PLATFORM_RESEND } }),
    );
    expect(route).toMatchObject({ connectionKey: "managed_send", usedPlatformFallback: true });
  });

  it("uses the env Resend key for managed sending when the platform row has none", () => {
    const route = resolveRoute(input({ env: { RESEND_API_KEY: "re_env_key_0000000000" } }));
    expect(route).toMatchObject({ connectionKey: "managed_send", credentials: { source: "env" } });
  });

  it("returns null for managed sending when no platform or env Resend key exists", () => {
    expect(resolveRoute(input({ platformProviders: { resend: { ...PLATFORM_RESEND, enabled: false } } }))).toBeNull();
  });

  it("does not use managed sending for a platform-only send or without a company", () => {
    const platformProviders = { resend: PLATFORM_RESEND };
    expect(resolveRoute(input({ platformOnly: true, platformProviders }))).toBeNull();
    expect(resolveRoute(input({ companySettings: null, platformProviders }))).toBeNull();
  });

  it("returns null when more than one company send route is active", () => {
    const route = resolveRoute(
      input({
        companyProviders: { resend: COMPANY_RESEND },
        connectionStates: [state(TENANT, "resend_send"), state(TENANT, "smtp_send")],
      }),
    );
    expect(route).toBeNull();
  });

  it("uses platform credentials when the company row defers to platform defaults", () => {
    const route = resolveRoute(
      input({
        companyProviders: {
          resend: { usePlatformDefaults: true, enabled: true, credentials: null },
        },
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [state(TENANT, "resend_send")],
      }),
    );
    expect(route?.credentials).toMatchObject({ source: "platform" });
    expect(route?.usedPlatformFallback).toBe(false);
  });

  it("uses platform credentials only for managed_send, never company credentials", () => {
    const route = resolveRoute(
      input({
        companyProviders: { resend: COMPANY_RESEND },
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [state(TENANT, "managed_send")],
      }),
    );
    expect(route).toMatchObject({
      connectionKey: "managed_send",
      credentials: { apiKeys: ["re_platform_key_000000001"], source: "platform" },
    });
  });

  it("returns null when the company resend row is disabled", () => {
    const route = resolveRoute(
      input({
        companyProviders: { resend: { ...COMPANY_RESEND, enabled: false } },
        connectionStates: [state(TENANT, "resend_send")],
      }),
    );
    expect(route).toBeNull();
  });

  it("resolves an SMTP company route with port-derived secure flag", () => {
    const route = resolveRoute(
      input({
        companyProviders: {
          smtp: {
            usePlatformDefaults: false,
            enabled: true,
            credentials: { smtp: { host: "smtp.acme.test", port: 465, username: "u", password: "p" } },
          },
        },
        connectionStates: [state(TENANT, "smtp_send")],
      }),
    );
    expect(route?.transport).toBe("smtp");
    expect(route?.credentials).toMatchObject({
      transport: "smtp",
      host: "smtp.acme.test",
      port: 465,
      secure: true,
      source: "company",
    });
  });

  it("keeps a stored implicit-TLS flag on a non-465 port", () => {
    const route = resolveRoute(
      input({
        companyProviders: {
          smtp: {
            usePlatformDefaults: false,
            enabled: true,
            credentials: { smtp: { host: "smtp.acme.test", port: 587, username: "u", password: "p", secure: true } },
          },
        },
        connectionStates: [state(TENANT, "smtp_send")],
      }),
    );
    expect(route?.credentials).toMatchObject({ transport: "smtp", port: 587, secure: true });
  });

  it("uses STARTTLS on port 587 when no TLS flag is stored", () => {
    const route = resolveRoute(
      input({
        companyProviders: {
          smtp: {
            usePlatformDefaults: false,
            enabled: true,
            credentials: { smtp: { host: "smtp.acme.test", port: 587, username: "u", password: "p" } },
          },
        },
        connectionStates: [state(TENANT, "smtp_send")],
      }),
    );
    expect(route?.credentials).toMatchObject({ transport: "smtp", port: 587, secure: false });
  });

  it("resolves a gmail route only when OAuth access is supplied", () => {
    const states = [state(TENANT, "gmail_send")];
    expect(resolveRoute(input({ connectionStates: states }))).toBeNull();
    const route = resolveRoute(
      input({
        connectionStates: states,
        gmailAccess: {
          gmail_send: { accountEmail: "sales@acme.test", accessToken: "ya29.token" },
        },
      }),
    );
    expect(route).toMatchObject({
      transport: "gmail",
      credentials: { transport: "gmail", accountEmail: "sales@acme.test", source: "company" },
    });
  });
});

describe("resolveRoute: system fallback", () => {
  it("falls back to the platform active route for system lane", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        companyProviders: { resend: COMPANY_RESEND },
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [
          state(TENANT, "resend_send", { health: "blocked" }),
          state(PLATFORM_TENANT_ID, "platform_resend_send"),
        ],
      }),
    );
    expect(route).toMatchObject({
      connectionKey: "platform_resend_send",
      usedPlatformFallback: true,
      credentials: { source: "platform" },
    });
  });

  it("skips a ready company route when platformOnly is set, and uses the platform sender", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        platformOnly: true,
        companyProviders: { resend: COMPANY_RESEND },
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [
          state(TENANT, "resend_send"),
          state(PLATFORM_TENANT_ID, "platform_resend_send"),
        ],
      }),
    );
    expect(route).toMatchObject({
      connectionKey: "platform_resend_send",
      usedPlatformFallback: true,
      credentials: { source: "platform" },
    });
  });

  it("refuses platformOnly sends on the manual lane", () => {
    const route = resolveRoute(
      input({
        lane: "manual",
        platformOnly: true,
        companyProviders: { resend: COMPANY_RESEND },
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [state(TENANT, "resend_send"), state(PLATFORM_TENANT_ID, "platform_resend_send")],
      }),
    );
    expect(route).toBeNull();
  });

  it("resolves platform-only mail (no company settings) from the platform route", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        companySettings: null,
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [state(PLATFORM_TENANT_ID, "platform_resend_send")],
      }),
    );
    expect(route).toMatchObject({ usedPlatformFallback: true, credentials: { source: "platform" } });
  });

  it("uses env credentials only as the last system-lane resort", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        companySettings: null,
        env: { RESEND_API_KEY: "re_env_key_0000000000", RESEND_API_KEY_2: "re_env_key_2_00000000" },
      }),
    );
    expect(route).toMatchObject({
      connectionKey: "env_resend",
      transport: "resend",
      usedPlatformFallback: true,
      credentials: {
        transport: "resend",
        apiKeys: ["re_env_key_0000000000", "re_env_key_2_00000000"],
        source: "env",
      },
    });
  });

  it("does not use env for manual lane even when nothing else is configured", () => {
    const route = resolveRoute(
      input({
        lane: "manual",
        companySettings: null,
        env: { RESEND_API_KEY: "re_env_key_0000000000" },
      }),
    );
    expect(route).toBeNull();
  });

  it("returns null when neither company, platform nor env can route", () => {
    expect(resolveRoute(input({ lane: "system", companySettings: null }))).toBeNull();
  });
});

describe("resolveRoute: platform From name", () => {
  it("carries the stored From name on a platform fallback route", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        companySettings: null,
        platformProviders: { resend: { enabled: true, credentials: { apiKeys: ["re_p_1"], fromName: " Ops Desk " } } },
        connectionStates: [state(PLATFORM_TENANT_ID, "platform_resend_send")],
      }),
    );
    expect(route).toMatchObject({ usedPlatformFallback: true, platformFromName: "Ops Desk" });
  });

  it("carries null when the platform row stores no From name", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        companySettings: null,
        platformProviders: { resend: PLATFORM_RESEND },
        connectionStates: [state(PLATFORM_TENANT_ID, "platform_resend_send")],
      }),
    );
    expect(route?.platformFromName).toBeNull();
  });

  it("reads the From name from the SMTP platform row", () => {
    const route = resolveRoute(
      input({
        lane: "system",
        companySettings: null,
        platformProviders: {
          smtp: {
            enabled: true,
            credentials: { host: "smtp.platform.test", port: 587, username: "u", password: "p", fromName: "Mailer" },
          },
        },
        connectionStates: [state(PLATFORM_TENANT_ID, "platform_smtp_send")],
      }),
    );
    expect(route).toMatchObject({ connectionKey: "platform_smtp_send", platformFromName: "Mailer" });
  });

  it("carries null on the env fallback", () => {
    const route = resolveRoute(
      input({ lane: "system", companySettings: null, env: { RESEND_API_KEY: "re_env_key_0000000000" } }),
    );
    expect(route).toMatchObject({ connectionKey: "env_resend", platformFromName: null });
  });

  it("never carries a platform From name on company routes", () => {
    const withPlatformName = {
      enabled: true,
      credentials: { apiKeys: ["re_p_1"], fromName: "Ops Desk" },
    };
    const companyRoute = resolveRoute(
      input({
        companyProviders: { resend: COMPANY_RESEND },
        platformProviders: { resend: withPlatformName },
        connectionStates: [state(TENANT, "resend_send")],
      }),
    );
    expect(companyRoute).not.toHaveProperty("platformFromName");

    // managed_send uses platform keys but is a company route: it keeps the company display name.
    const managedRoute = resolveRoute(
      input({
        platformProviders: { resend: withPlatformName },
        connectionStates: [state(TENANT, "managed_send")],
      }),
    );
    expect(managedRoute).toMatchObject({
      connectionKey: "managed_send",
      usedPlatformFallback: false,
      credentials: { source: "platform" },
    });
    expect(managedRoute).not.toHaveProperty("platformFromName");
  });
});

describe("helpers", () => {
  it("maps connection keys to transports", () => {
    expect(transportForConnectionKey("resend_send")).toBe("resend");
    expect(transportForConnectionKey("platform_smtp_send")).toBe("smtp");
    expect(transportForConnectionKey("gmail_send")).toBe("gmail");
    expect(transportForConnectionKey("outlook_send")).toBe("smtp");
  });

  it("reads nested and flat SMTP credential shapes", () => {
    const flat = { host: "h", port: 587, username: "u", password: "p" };
    expect(readSmtpCredentials(flat)).toEqual(flat);
    expect(readSmtpCredentials({ smtp: flat })).toEqual(flat);
    expect(readSmtpCredentials({ host: "h", port: 587, username: "u", password: "" })).toBeNull();
  });

  it("defaults env SMTP port to 587", () => {
    expect(
      readEnvSmtpCredentials({ SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASSWORD: "p" }),
    ).toEqual({ host: "h", port: 587, username: "u", password: "p" });
  });
});

describe("resolveRoute: SMTP send mailboxes", () => {
  const BOX_A = "11111111-2222-4333-8444-555555555555";
  const BOX_B = "66666666-7777-4888-8999-aaaaaaaaaaaa";

  it("sends through the active SMTP mailbox with its own credentials", () => {
    const route = resolveRoute(
      input({
        connectionStates: [state(TENANT, `smtp_send:${BOX_B}`, { outboundIdentityName: "Moiz", replyToEmail: "moiz@acme.test" })],
        smtpMailboxes: {
          [`smtp_send:${BOX_A}`]: { host: "smtp.hostinger.com", port: 465, username: "info@acme.test", password: "pw-a" },
          [`smtp_send:${BOX_B}`]: { host: "smtp.hostinger.com", port: 465, username: "moiz@acme.test", password: "pw-b" },
        },
      }),
    );
    expect(route).toMatchObject({
      connectionKey: `smtp_send:${BOX_B}`,
      transport: "smtp",
      usedPlatformFallback: false,
      credentials: { transport: "smtp", username: "moiz@acme.test", password: "pw-b", source: "company" },
    });
  });

  it("never falls back to another mailbox's or the platform's SMTP credentials", () => {
    const route = resolveRoute(
      input({
        companyProviders: { smtp: { usePlatformDefaults: false, enabled: true, credentials: { host: "smtp.company.test", port: 587, username: "x", password: "y" } } },
        platformProviders: { smtp: { enabled: true, credentials: { host: "smtp.platform.test", port: 587, username: "p", password: "q" } } },
        connectionStates: [state(TENANT, `smtp_send:${BOX_A}`)],
        smtpMailboxes: {},
      }),
    );
    expect(route).toBeNull();
  });

  it("maps an SMTP mailbox key to the smtp transport", () => {
    expect(transportForConnectionKey(`smtp_send:${BOX_A}`)).toBe("smtp");
  });
});

describe("platform Resend fallback accounts", () => {
  const FALLBACK = { apiKeys: ["re_fallback_one_00000001"], fromEmail: "support@one.test", fromName: "One Desk" };
  const PLATFORM = { enabled: true, credentials: { apiKeys: ["re_platform_key_000000001"], fallbacks: [FALLBACK] } };
  const PLATFORM_STATE = state(PLATFORM_TENANT_ID, "platform_resend_send");

  it("reads only complete accounts, at most three", () => {
    const four = Array.from({ length: 4 }, (_, i) => ({ apiKeys: [`re_key_${i}_0000000000`], fromEmail: `s@d${i}.test` }));
    expect(readResendFallbacks({ fallbacks: [{ apiKeys: ["re_x"] }, { fromEmail: "a@b.test" }, ...four] })).toHaveLength(3);
    expect(readResendFallbacks({ apiKeys: ["re_a"] })).toEqual([]);
    expect(readResendFallbacks(null)).toEqual([]);
  });

  it("attaches the fallbacks to the managed route", () => {
    const route = resolveRoute(
      input({ platformProviders: { resend: PLATFORM }, connectionStates: [PLATFORM_STATE] }),
    );
    expect(route).toMatchObject({
      connectionKey: "managed_send",
      credentials: { source: "platform", fallbacks: [FALLBACK] },
    });
  });

  it("carries the main account's own From address when a backup was made main", () => {
    const platform = { enabled: true, credentials: { ...PLATFORM.credentials, fromEmail: "info@main.test" } };
    const route = resolveRoute(input({ platformProviders: { resend: platform }, connectionStates: [PLATFORM_STATE] }));
    expect(route).toMatchObject({ credentials: { source: "platform", fromEmail: "info@main.test" } });
    const plain = resolveRoute(input({ platformProviders: { resend: PLATFORM }, connectionStates: [PLATFORM_STATE] }));
    expect(plain && "credentials" in plain ? (plain.credentials as { fromEmail?: string }).fromEmail : null).toBeUndefined();
  });

  it("attaches the fallbacks to the platform route on the system lane", () => {
    const route = resolveRoute(
      input({ lane: "system", companySettings: null, platformProviders: { resend: PLATFORM }, connectionStates: [PLATFORM_STATE] }),
    );
    expect(route).toMatchObject({
      connectionKey: "platform_resend_send",
      credentials: { source: "platform", fallbacks: [FALLBACK] },
    });
  });

  it("leaves credentials without a fallbacks field when none are saved", () => {
    const route = resolveRoute(
      input({
        platformProviders: { resend: { enabled: true, credentials: { apiKeys: ["re_platform_key_000000001"] } } },
        connectionStates: [PLATFORM_STATE],
      }),
    );
    expect(route?.credentials).not.toHaveProperty("fallbacks");
  });

  it("gives company-owned and env credentials no fallbacks", () => {
    const company = resolveRoute(
      input({
        companyProviders: { resend: { usePlatformDefaults: false, enabled: true, credentials: { apiKeys: ["re_company_key_0000000001"] } } },
        platformProviders: { resend: PLATFORM },
        connectionStates: [state(TENANT, "resend_send")],
      }),
    );
    expect(company?.credentials).not.toHaveProperty("fallbacks");

    const env = resolveRoute(input({ lane: "system", companySettings: null, env: { RESEND_API_KEY: "re_env_key_00000000001" } }));
    expect(env?.credentials).not.toHaveProperty("fallbacks");
  });
});
